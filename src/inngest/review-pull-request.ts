import { inngest } from "./client";
import { getPullRequestHeadSha, findReviewComment, fetchPullRequestDiff, postComment, updateComment } from "@/lib/github/app";
import { reviewDiff } from "@/lib/review/review-diff";
import { formatReviewComment, reviewMarker } from "@/lib/review/format";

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

        //same commmit already reviewed
        if (existing?.reviewedSha === headSha) {
            return "skipped";
        }

        const diff = await step.run("fetch-diff", () =>
            fetchPullRequestDiff(installationId, owner, repo, pullNumber),
        );

        const reviewText = await step.run("review-diff", async () => {
            const outcome = await reviewDiff(diff);

            // Claude unreachable or bad answer: throw, so Inngest retries this step
            if (!outcome.ok && outcome.status ===502) {
                throw new Error(outcome.error);
            }

            return outcome.ok
                ? formatReviewComment(outcome.review, outcome.skippedFiles, outcome.costUsd)
                : `## 🤖 PR Explainer review\n\nCould not review this pull request: ${outcome.error}`;
        });

        const comment = reviewText + "\n\n" + reviewMarker(headSha);

        await step.run("save-comment", async () => {
            if (existing) {
                await updateComment(installationId, owner, repo, existing.id, comment);
            } else {
                await postComment(installationId, owner, repo, pullNumber, comment);
            }
        });

        return existing ? "updated" : "posted";
    },
);
