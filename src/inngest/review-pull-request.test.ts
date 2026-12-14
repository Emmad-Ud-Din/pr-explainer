import { describe, it, expect, vi, beforeEach } from "vitest";
import { InngestTestEngine } from "@inngest/test";

// Fakes for everything the function calls (no real GitHub or Claude)
const { getPullRequestHeadSha, findReviewComment, fetchPullRequestDiff, postComment, updateComment, reviewDiff } =
    vi.hoisted(() => ({
        getPullRequestHeadSha: vi.fn(),
        findReviewComment: vi.fn(),
        fetchPullRequestDiff: vi.fn(),
        postComment: vi.fn(),
        updateComment: vi.fn(),
        reviewDiff: vi.fn(),
    }));

vi.mock("@/lib/github/app", () => ({
    getPullRequestHeadSha,
    findReviewComment,
    fetchPullRequestDiff,
    postComment,
    updateComment,
}));
vi.mock("@/lib/review/review-diff", () => ({ reviewDiff }));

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
    usage: {},
    costUsd: 0.0286,
    skippedFiles: [],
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
    reviewDiff.mockResolvedValue(GOOD_REVIEW);
});

describe("reviewPullRequest (Inngest function)", () => {
    it("reviews the diff and posts a new comment with the marker", async () => {
        const { result } = await runFunction();

        expect(result).toBe("posted");
        expect(fetchPullRequestDiff).toHaveBeenCalledWith(42, "Emmad-Ud-Din", "pr-explainer-playground", 7);
        expect(reviewDiff).toHaveBeenCalledWith(DIFF);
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
        expect(reviewDiff).not.toHaveBeenCalled();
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

    it("fails the step when Claude is unreachable, so Inngest retries it", async () => {
        reviewDiff.mockResolvedValue({ ok: false, status: 502, error: "Could not reach the AI service." });

        const { error } = await runFunction();

        expect(error).toMatchObject({ message: "Could not reach the AI service." });
        expect(postComment).not.toHaveBeenCalled();
        expect(updateComment).not.toHaveBeenCalled();
    });

    it("posts an explanation without retrying when the diff is too large", async () => {
        reviewDiff.mockResolvedValue({ ok: false, status: 413, error: "This diff is too large to review." });

        const { result, error } = await runFunction();

        expect(error).toBeUndefined();
        expect(result).toBe("posted");
        expect(postComment.mock.calls[0][4]).toContain(
            "Could not review this pull request: This diff is too large to review.",
        );
    });
});
