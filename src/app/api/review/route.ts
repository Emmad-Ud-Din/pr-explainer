import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ReviewSchema } from "@/lib/review/schema";
import { splitDiffByFile } from "@/lib/review/diff";
import { shouldReviewFile } from "@/lib/diff-filter";

const client = new Anthropic();

const MAX_DIFF_CHARS=100_000;
const SYSTEM_PROMPT = `You are a senior software engineer reviewing a pull request. Your job
is to look for any bugs, security issues, unhandled errors and edge cases. You can ignore any
style or formatting nitpicks, they are not necessary. For each risk, name the file, the line 
in the new version when possible, and the exact code involved. If there are no real problems,
you should return an empty risks list, do not invent any issues. In a diff,lines starting 
with + were added, - were removed, and the rest are unchanged context. If the diff does not 
show file names, set file to null instead of guessing.`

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

    if (diff.trim() === '') {
        return Response.json({ error: 'Paste a diff to review' }, { status: 400 });
    }

    const patches= splitDiffByFile(diff);
    let diffToReview=diff;
    let skippedFiles: string[]=[];

    if(patches.length>0){
        const kept= patches.filter((patch)=>shouldReviewFile(patch.filename));
        skippedFiles=patches
        .filter((patch)=>!shouldReviewFile(patch.filename))
        .map((patch)=>patch.filename);
        
        if(kept.length===0){
        return Response.json(
            {error:"Every file in this diff was skipped (lockfiles, generated or binary files), so there is nothing to review."},
        {status:422});
    }
    diffToReview=kept.map((patch)=>patch.patch).join("\n");
    }

    if(diffToReview.length>MAX_DIFF_CHARS){
        return Response.json({error: `This diff is too large to review. Try a request less than ${MAX_DIFF_CHARS} characters `}, {status:413});
    }

    let response;
    try {
        response = await client.messages.parse({
            model: "claude-opus-5-5",
            max_tokens: 4000,
            system: SYSTEM_PROMPT,
            output_config: {
                format: zodOutputFormat(ReviewSchema),
            },
            messages: [
                {
                    role: 'user',
                    content: ` Review this diff: \n\n${diffToReview}`,
                },
            ],
        });
    } catch (error) {
        console.error("Claude request failed", error);
        return Response.json(
            { error: "Could not reach the AI service. Please try again." },
            { status: 502 });
    }

    const review = response.parsed_output;
    if (!review) {
        return Response.json({ error: "The AI's answer did not match the review format." },
            { status: 502 }
        )
    }

    return Response.json({ review, usage: response.usage, skippedFiles });
}
