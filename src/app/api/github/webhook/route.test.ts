import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";

// Fakes for everything the route calls, plus a list to hold after() work
const { fetchPullRequestDiff, postComment, reviewDiff, pending } = vi.hoisted(() => ({
    fetchPullRequestDiff: vi.fn(),
    postComment: vi.fn(),
    reviewDiff: vi.fn(),
    pending: [] as Array<() => Promise<unknown>>,
}));

vi.mock("@/lib/github/app", () => ({ fetchPullRequestDiff, postComment }));
vi.mock("@/lib/review/review-diff", () => ({ reviewDiff }));
vi.mock("next/server", () => ({
    after: (fn: () => Promise<unknown>) => { pending.push(fn); },   // store, don't run
}));

import { POST } from "./route";

const SECRET = "test-secret";

// Sends a delivery to the route, signed like GitHub would (unless a signature is given)
function deliver(event: string, body: unknown, signature?: string) {
    const payload = JSON.stringify(body);
    const validSignature = "sha256=" + createHmac("sha256", SECRET).update(payload).digest("hex");
    return POST(
        new Request("http://localhost/api/github/webhook", {
            method: "POST",
            headers: { "X-GitHub-Event": event, "X-Hub-Signature-256": signature ?? validSignature },
            body: payload,
        }),
    );
}

// Runs the work the route scheduled with after()
async function runBackgroundWork() {
    while (pending.length > 0) {
        await pending.shift()!();
    }
}

// A minimal pull_request payload: only the fields the route reads
const PR_OPENED = {
    action: "opened",
    number: 7,
    installation: { id: 42 },
    repository: { name: "pr-explainer-playground", owner: { login: "Emmad-Ud-Din" } },
};

const DIFF = "diff --git a/sum.js b/sum.js\n+let x = 1;";

beforeEach(() => {
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
    pending.length = 0;
    fetchPullRequestDiff.mockReset();
    postComment.mockReset();
    reviewDiff.mockReset();
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe("POST /api/github/webhook", () => {
    it("returns 500 when the webhook secret is not configured", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubEnv("GITHUB_WEBHOOK_SECRET", "");

        const response = await deliver("pull_request", PR_OPENED);

        expect(response.status).toBe(500);
        expect(pending).toHaveLength(0);
    });

    it("rejects a bad signature with 401 and schedules no work", async () => {
        const response = await deliver("pull_request", PR_OPENED, "sha256=fake");

        expect(response.status).toBe(401);
        expect(pending).toHaveLength(0);
    });

    it("rejects a body that was changed after signing", async () => {
        const original = JSON.stringify(PR_OPENED);
        const signature = "sha256=" + createHmac("sha256", SECRET).update(original).digest("hex");

        const response = await deliver("pull_request", { ...PR_OPENED, number: 999 }, signature);

        expect(response.status).toBe(401);
        expect(pending).toHaveLength(0);
    });

    it("answers a ping with pong", async () => {
        const response = await deliver("ping", { zen: "Keep it logically awesome." });

        expect(response.status).toBe(200);
        expect((await response.json()).message).toBe("pong");
        expect(pending).toHaveLength(0);
    });

    it("ignores events that are not pull requests", async () => {
        const response = await deliver("issues", { action: "opened" });

        expect(response.status).toBe(200);
        expect(pending).toHaveLength(0);
    });

    it("ignores pull request actions it does not review", async () => {
        const response = await deliver("pull_request", { ...PR_OPENED, action: "closed" });

        expect(response.status).toBe(200);
        expect((await response.json()).message).toBe("Ignored action: closed");
        expect(pending).toHaveLength(0);
    });

    it("also reviews when new commits are pushed", async () => {
        const response = await deliver("pull_request", { ...PR_OPENED, action: "synchronize" });

        expect(response.status).toBe(202);
        expect(pending).toHaveLength(1);
    });

    it("replies 202 first, then reviews and posts a comment", async () => {
        fetchPullRequestDiff.mockResolvedValue(DIFF);
        reviewDiff.mockResolvedValue({
            ok: true,
            review: { summary: "Adds a variable.", risks: [], questions: [] },
            usage: {},
            skippedFiles: [],
        });

        const response = await deliver("pull_request", PR_OPENED);

        // The reply comes BEFORE any work happens
        expect(response.status).toBe(202);
        expect(fetchPullRequestDiff).not.toHaveBeenCalled();
        expect(postComment).not.toHaveBeenCalled();

        await runBackgroundWork();

        expect(fetchPullRequestDiff).toHaveBeenCalledWith(42, "Emmad-Ud-Din", "pr-explainer-playground", 7);
        expect(reviewDiff).toHaveBeenCalledWith(DIFF);
        expect(postComment).toHaveBeenCalledTimes(1);

        const [installationId, owner, repo, pullNumber, commentText] = postComment.mock.calls[0];
        expect([installationId, owner, repo, pullNumber]).toEqual([42, "Emmad-Ud-Din", "pr-explainer-playground", 7]);
        expect(commentText).toContain("## 🤖 PR Explainer review");
        expect(commentText).toContain("### Summary\nAdds a variable.");
    });

    it("posts an explanation when the review cannot be done", async () => {
        fetchPullRequestDiff.mockResolvedValue(DIFF);
        reviewDiff.mockResolvedValue({ ok: false, status: 413, error: "This diff is too large to review." });

        await deliver("pull_request", PR_OPENED);
        await runBackgroundWork();

        expect(postComment).toHaveBeenCalledTimes(1);
        expect(postComment.mock.calls[0][4]).toContain(
            "Could not review this pull request: This diff is too large to review.",
        );
    });

    it("logs the error and posts nothing when fetching the diff fails", async () => {
        const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
        fetchPullRequestDiff.mockRejectedValue(new Error("GitHub down"));

        const response = await deliver("pull_request", PR_OPENED);
        expect(response.status).toBe(202);

        await runBackgroundWork();

        expect(reviewDiff).not.toHaveBeenCalled();
        expect(postComment).not.toHaveBeenCalled();
        expect(errorLog).toHaveBeenCalled();
        expect(String(errorLog.mock.calls[0][0])).toContain("Review failed for PR #7");
    });
});
