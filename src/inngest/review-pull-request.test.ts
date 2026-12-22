import { describe, it, expect, vi, beforeEach } from "vitest";
import { InngestTestEngine } from "@inngest/test";

// Fakes for everything the function calls (no real GitHub or Claude)
const { getPullRequestHeadSha, findReviewComment, fetchPullRequestDiff, postComment, updateComment, reviewChunk, saveReview } =
    vi.hoisted(() => ({
        getPullRequestHeadSha: vi.fn(),
        findReviewComment: vi.fn(),
        fetchPullRequestDiff: vi.fn(),
        postComment: vi.fn(),
        updateComment: vi.fn(),
        reviewChunk: vi.fn(),
        saveReview: vi.fn(),
    }));

vi.mock("@/lib/github/app", () => ({
    getPullRequestHeadSha,
    findReviewComment,
    fetchPullRequestDiff,
    postComment,
    updateComment,
}));
// Only the Claude call is faked; the real prepareDiff splits the diff into chunks
vi.mock("@/lib/review/review-diff", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/review/review-diff")>()),
    reviewChunk,
}));

// Only the database write is faked; the real row builders run
vi.mock("@/lib/db/reviews", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/db/reviews")>()),
    saveReview,
}));

import { reviewPullRequest } from "./review-pull-request";

// The event the webhook sends
const EVENT = {
    name: "github/pull_request.changed",
    data: { installationId: 42, owner: "Emmad-Ud-Din", repo: "pr-explainer-playground", pullNumber: 7 },
};

const DIFF = "diff --git a/sum.js b/sum.js\n+let x = 1;";

const GOOD_REVIEW = {
    ok: true,
    review: { summary: "Adds a variable.", risks: [], questions: [] },
    costUsd: 0.0286,
};

// A fresh test engine for every run, so no saved step results leak between tests
function runFunction() {
    return new InngestTestEngine({ function: reviewPullRequest, events: [EVENT] }).execute();
}

beforeEach(() => {
    vi.resetAllMocks();
    getPullRequestHeadSha.mockResolvedValue("abc1234"); // the PR's current latest commit
    findReviewComment.mockResolvedValue(null);          // no review comment yet
    fetchPullRequestDiff.mockResolvedValue(DIFF);
    reviewChunk.mockResolvedValue(GOOD_REVIEW);
});

describe("reviewPullRequest (Inngest function)", () => {
    it("reviews the diff and posts a new comment with the marker", async () => {
        const { result } = await runFunction();

        expect(result).toBe("posted");
        expect(fetchPullRequestDiff).toHaveBeenCalledWith(42, "Emmad-Ud-Din", "pr-explainer-playground", 7);
        expect(reviewChunk).toHaveBeenCalledWith(DIFF, 1, 1);
        expect(postComment).toHaveBeenCalledTimes(1);

        const [installationId, owner, repo, pullNumber, commentText] = postComment.mock.calls[0];
        expect([installationId, owner, repo, pullNumber]).toEqual([42, "Emmad-Ud-Din", "pr-explainer-playground", 7]);
        expect(commentText).toContain("### Summary\nAdds a variable.");
        expect(commentText).toContain("Review cost: $0.029");
        expect(commentText).toContain("<!-- pr-explainer sha=abc1234 -->");
        expect(updateComment).not.toHaveBeenCalled();
    });

    it("saves the review after posting the comment", async () => {
        reviewChunk.mockResolvedValue({
            ok: true,
            review: {
                summary: "Adds a variable.",
                risks: [
                    { file: "a.js", line: 1, severity: "high", title: "A", explanation: "..." },
                    { file: "a.js", line: 2, severity: "low", title: "B", explanation: "..." },
                    { file: "a.js", line: 3, severity: "low", title: "C", explanation: "..." },
                ],
                questions: [],
            },
            costUsd: 0.0286,
        });

        await runFunction();

        expect(saveReview).toHaveBeenCalledTimes(1);
        expect(saveReview).toHaveBeenCalledWith({
            owner: "Emmad-Ud-Din",
            repo: "pr-explainer-playground",
            pullNumber: 7,
            headSha: "abc1234",
            status: "reviewed",
            parts: 1,
            highRisks: 1,
            mediumRisks: 0,
            lowRisks: 2,
            costUsd: 0.0286,
        });
        // The comment comes first, so a database problem cannot stop it
        expect(postComment.mock.invocationCallOrder[0]).toBeLessThan(saveReview.mock.invocationCallOrder[0]);
    });

    it("saves nothing when the commit was already reviewed", async () => {
        findReviewComment.mockResolvedValue({ id: 99, reviewedSha: "abc1234" });

        await runFunction();

        expect(saveReview).not.toHaveBeenCalled();
    });

    it("skips everything when the current commit was already reviewed", async () => {
        findReviewComment.mockResolvedValue({ id: 99, reviewedSha: "abc1234" });

        const { result } = await runFunction();

        expect(result).toBe("skipped");
        expect(fetchPullRequestDiff).not.toHaveBeenCalled();
        expect(reviewChunk).not.toHaveBeenCalled();
        expect(postComment).not.toHaveBeenCalled();
        expect(updateComment).not.toHaveBeenCalled();
    });

    it("updates the existing comment when there are new commits", async () => {
        findReviewComment.mockResolvedValue({ id: 99, reviewedSha: "old0000" });

        const { result } = await runFunction();

        expect(result).toBe("updated");
        expect(updateComment).toHaveBeenCalledTimes(1);
        const [installationId, owner, repo, commentId, commentText] = updateComment.mock.calls[0];
        expect([installationId, owner, repo, commentId]).toEqual([42, "Emmad-Ud-Din", "pr-explainer-playground", 99]);
        expect(commentText).toContain("<!-- pr-explainer sha=abc1234 -->");
        expect(commentText).not.toContain("old0000");
        expect(postComment).not.toHaveBeenCalled();
    });

    it("fails the chunk's step when Claude is unreachable, so Inngest retries it", async () => {
        reviewChunk.mockResolvedValue({ ok: false, status: 502, error: "Could not reach the AI service." });

        const { error } = await runFunction();

        expect(error).toMatchObject({ message: "Could not reach the AI service." });
        expect(postComment).not.toHaveBeenCalled();
        expect(updateComment).not.toHaveBeenCalled();
    });

    it("posts an explanation without calling Claude when the diff is too large", async () => {
        // 4 files of 100,000 characters each: more than 3 chunks
        const huge = [1, 2, 3, 4].map((n) => `diff --git a/f${n}.js b/f${n}.js\n+${"x".repeat(99_000)}`).join("\n");
        fetchPullRequestDiff.mockResolvedValue(huge);

        const { result, error } = await runFunction();

        expect(error).toBeUndefined();
        expect(result).toBe("posted");
        expect(reviewChunk).not.toHaveBeenCalled();
        expect(postComment.mock.calls[0][4]).toContain("Could not review this pull request: This diff is too large");
        expect(saveReview).toHaveBeenCalledWith(
            expect.objectContaining({ status: "not_reviewed", error: expect.stringContaining("too large") }),
        );
    });

    it("reviews each chunk separately and merges them into one comment", async () => {
        const twoChunks = [1, 2].map((n) => `diff --git a/f${n}.js b/f${n}.js\n+${"x".repeat(60_000)}`).join("\n");
        fetchPullRequestDiff.mockResolvedValue(twoChunks);
        reviewChunk
            .mockResolvedValueOnce({ ok: true, review: { summary: "First part.", risks: [], questions: [] }, costUsd: 0.01 })
            .mockResolvedValueOnce({ ok: true, review: { summary: "Second part.", risks: [], questions: [] }, costUsd: 0.02 });

        const { result, ctx } = await runFunction();

        expect(result).toBe("posted");
        expect(reviewChunk).toHaveBeenCalledTimes(2);
        // Each chunk is told which part it is
        expect(reviewChunk).toHaveBeenCalledWith(expect.stringContaining("f1.js"), 1, 2);
        expect(reviewChunk).toHaveBeenCalledWith(expect.stringContaining("f2.js"), 2, 2);
        // Each chunk runs in its own step, numbered like the parts in the comment
        expect(ctx.step.run).toHaveBeenCalledWith("review-part-1", expect.any(Function));
        expect(ctx.step.run).toHaveBeenCalledWith("review-part-2", expect.any(Function));
        const commentText = postComment.mock.calls[0][4];
        expect(commentText).toContain("**Part 1:** First part.");
        expect(commentText).toContain("**Part 2:** Second part.");
        expect(commentText).toContain("Review cost: $0.030");
        // The row records the number of parts and the total cost. (After parallel steps the
        // test engine runs the later steps twice, so we check the call rather than the count.)
        expect(saveReview).toHaveBeenLastCalledWith(expect.objectContaining({ parts: 2, costUsd: 0.03 }));
    });
});
