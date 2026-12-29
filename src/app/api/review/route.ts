import { reviewDiff } from "@/lib/review/review-diff";
import { allowReview } from "@/lib/rate-limit";

//the visitors IP address, as reported by vercel
function visitorId(request:Request):string{
    const forwarded= request.headers.get("x-forwarded-for");
    //the header can hold several addresses: "client, proxy1, proxy2"
    const first= forwarded?.split(",")[0].trim();
    return first || "unknown";
}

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

    let allowed:boolean;
    try{
        allowed= await allowReview(visitorId(request));
    }catch (error){
        console.error("Rate limit check failed", error);
        //redis is down or not configured
        return Response.json({error: "Reviews are unavailable right now. Please try again later."}, {status:503});
    }
    if(!allowed){
        return Response.json({error: "Too many reviews. Please try again later."}, {status:429});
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
