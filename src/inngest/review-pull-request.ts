import { inngest } from "./client";
import { getPullRequestHeadSha, findReviewComment, fetchPullRequestDiff, postComment, updateComment } from "@/lib/github/app";
import { prepareDiff, reviewChunk } from "@/lib/review/review-diff";
import { mergeReviews } from "@/lib/review/merge";
import { formatReviewComment, reviewMarker } from "@/lib/review/format";
import { reviewedRow, notReviewedRow, saveReview } from "@/lib/db/reviews";
import type { NewReviewRow } from "@/lib/db/schema";

//what the webhook sends in an event
export type ReviewRequest = {
    installationId: number,
    owner: string,
    repo: string,
    pullNumber: number,
};

export const reviewPullRequest = inngest.createFunction({
    id: "review-pull-request",
    retries: 3,
    triggers: [{ event: "github/pull_request.changed" }],
},
    async ({ event, step }) => {
        const { installationId, owner, repo, pullNumber } = event.data as ReviewRequest;

        const headSha = await step.run("get-head-sha", () =>
            getPullRequestHeadSha(installationId, owner, repo, pullNumber),
        );

        const existing = await step.run("find-review-comment", () =>
            findReviewComment(installationId, owner, repo, pullNumber)
        );

        //same commit already reviewed
        if (existing?.reviewedSha === headSha) {
            return "skipped";
        }

        const diff = await step.run("fetch-diff", () =>
            fetchPullRequestDiff(installationId, owner, repo, pullNumber),
        );

        //splitting is quick and always gives the same result, so it does not need a step

        const prepared = prepareDiff(diff);

        const commit = { owner, repo, pullNumber, headSha };

        let reviewText: string;

        let row: NewReviewRow;

        if (!prepared.ok) {
            //too large, empty, or only generated files: explain instead of reviewing
            reviewText = `## 🤖 PR Explainer review\n\nCould not review this pull request: ${prepared.error}`;
            row = notReviewedRow(commit, prepared.error);
        } else {
            //one step per chunk, all run in parallel; a failed chunk is retried on its own
            const parts = await Promise.all(
                prepared.chunks.map((chunk, index) =>
                    step.run(`review-part-${index + 1}`, async () => {
                        const outcome = await reviewChunk(chunk, index + 1, prepared.chunks.length);
                        //claude unreachable or bad answer: throw, so Inngest retries this chunk
                        if (!outcome.ok) {
                            throw new Error(outcome.error);
                        }
                        return outcome;
                    }),
                ),
            );
            const review = mergeReviews(parts.map((part) => part.review));
            const costUsd = parts.reduce((total, part) => total + part.costUsd, 0);
            reviewText = formatReviewComment(review, prepared.skippedFiles, costUsd);
            row = reviewedRow(commit, review, parts.length, costUsd);
        }

        const comment = reviewText + "\n\n" + reviewMarker(headSha);

        await step.run("save-comment", async () => {
            if (existing) {
                await updateComment(installationId, owner, repo, existing.id, comment);
            } else {
                await postComment(installationId, owner, repo, pullNumber, comment);
            }
        });
        // Saved last, so a database problem never stops the comment from being posted
        await step.run("save-review", () => saveReview(row));
        return existing ? "updated" : "posted";
    },
);
