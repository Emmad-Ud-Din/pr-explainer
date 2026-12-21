import { describe, it, expect, vi, beforeEach } from "vitest";
import { InngestTestEngine } from "@inngest/test";

// Fakes for everything the function calls (no real GitHub or Claude)
const { getPullRequestHeadSha, findReviewComment, fetchPullRequestDiff, postComment, updateComment, reviewChunk } =
    vi.hoisted(() => ({
        getPullRequestHeadSha: vi.fn(),
        findReviewComment: vi.fn(),
        fetchPullRequestDiff: vi.fn(),
        postComment: vi.fn(),
        updateComment: vi.fn(),
        reviewChunk: vi.fn(),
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
    });
});
