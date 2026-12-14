import { verifySignature } from "@/lib/github/verify-signature";
import { inngest } from "@/inngest/client";
import type { ReviewRequest } from "@/inngest/review-pull-request";

const ACTIONS_TO_REVIEW = ["opened", "reopened", "synchronize"];



export async function POST(request: Request) {
    const secret = process.env.GITHUB_WEBHOOK_SECRET;
    if (!secret) {
        console.error("GITHUB_WEBHOOK_SECRET is not set");
        return Response.json({ error: "Webhook not configured" }, { status: 500 });
    }

    const payload = await request.text();
    const signature = request.headers.get("X-Hub-Signature-256");

    if (!verifySignature(payload, signature, secret)) {
        return Response.json({ error: "Invalid signature" }, { status: 401 });
    }

    const event = request.headers.get("X-GitHub-Event");

    if (event === 'ping') {
        return Response.json({ message: "pong" });
    }

    if (event !== 'pull_request') {
        return Response.json({ error: `Ignored event: ${event}` });
    }

    const body = JSON.parse(payload);
    if (!ACTIONS_TO_REVIEW.includes(body.action)) {
        return Response.json({ message: `Ignored action: ${body.action}` });
    }

    const installationId = body.installation.id;
    const owner = body.repository.owner.login;
    const repo = body.repository.name;
    const pullNumber = body.number;

    try {
        await inngest.send({
            name: "github/pull_request.changed",
            data: { installationId, owner, repo, pullNumber } satisfies ReviewRequest,
        });
    } catch (error) {
        console.error(`Could not queue a review for PR #${pullNumber} in ${owner}/${repo}`, error);
        return Response.json({ error: "Could not queue the review" }, { status: 500 });
    }

    return Response.json({ message: "Review queued" }, { status: 202 });
}
