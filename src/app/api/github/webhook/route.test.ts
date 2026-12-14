import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";

// Fake Inngest client: we only check that the right event is sent
const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/inngest/client", () => ({ inngest: { send } }));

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

// A minimal pull_request payload: only the fields the route reads
const PR_OPENED = {
    action: "opened",
    number: 7,
    installation: { id: 42 },
    repository: { name: "pr-explainer-playground", owner: { login: "Emmad-Ud-Din" } },
    pull_request: { head: { sha: "abc1234" } },
};

beforeEach(() => {
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
    send.mockReset();
    send.mockResolvedValue({ ids: ["event-1"] });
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
        expect(send).not.toHaveBeenCalled();
    });

    it("rejects a bad signature with 401 and schedules no work", async () => {
        const response = await deliver("pull_request", PR_OPENED, "sha256=fake");

        expect(response.status).toBe(401);
        expect(send).not.toHaveBeenCalled();
    });

    it("rejects a body that was changed after signing", async () => {
        const original = JSON.stringify(PR_OPENED);
        const signature = "sha256=" + createHmac("sha256", SECRET).update(original).digest("hex");

        const response = await deliver("pull_request", { ...PR_OPENED, number: 999 }, signature);

        expect(response.status).toBe(401);
        expect(send).not.toHaveBeenCalled();
    });

    it("answers a ping with pong", async () => {
        const response = await deliver("ping", { zen: "Keep it logically awesome." });

        expect(response.status).toBe(200);
        expect((await response.json()).message).toBe("pong");
        expect(send).not.toHaveBeenCalled();
    });

    it("ignores events that are not pull requests", async () => {
        const response = await deliver("issues", { action: "opened" });

        expect(response.status).toBe(200);
        expect(send).not.toHaveBeenCalled();
    });

    it("ignores pull request actions it does not review", async () => {
        const response = await deliver("pull_request", { ...PR_OPENED, action: "closed" });

        expect(response.status).toBe(200);
        expect((await response.json()).message).toBe("Ignored action: closed");
        expect(send).not.toHaveBeenCalled();
    });

    it("queues a review event and replies 202", async () => {
        const response = await deliver("pull_request", PR_OPENED);

        expect(response.status).toBe(202);
        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith({
            name: "github/pull_request.changed",
            data: { installationId: 42, owner: "Emmad-Ud-Din", repo: "pr-explainer-playground", pullNumber: 7 },
        });
    });

    it("also queues a review when new commits are pushed", async () => {
        const response = await deliver("pull_request", { ...PR_OPENED, action: "synchronize" });

        expect(response.status).toBe(202);
        expect(send).toHaveBeenCalledTimes(1);
    });

    it("returns 500 when the event cannot be queued, so GitHub shows a failed delivery", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        send.mockRejectedValue(new Error("Inngest unavailable"));

        const response = await deliver("pull_request", PR_OPENED);

        expect(response.status).toBe(500);
    });
});
