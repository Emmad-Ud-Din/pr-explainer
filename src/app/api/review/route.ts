import { reviewDiff } from "@/lib/review/review-diff";

export async function POST(request: Request) {

    let body;
    try {
        body = await request.json();
    } catch {
        return Response.json({ error: "Request body must be JSON" }, { status: 400 });
    }

    const diff = body.diff;
    if (typeof diff !== 'string') {
        return Response.json({ error: "Diff must be a string" }, { status: 400 });
    }

    const outcome = await reviewDiff(diff);

    if (!outcome.ok) {
        return Response.json({ error: outcome.error }, { status: outcome.status });
    }

    return Response.json({
        review: outcome.review,
        costUsd: outcome.costUsd,
        skippedFiles: outcome.skippedFiles,
    });
}
