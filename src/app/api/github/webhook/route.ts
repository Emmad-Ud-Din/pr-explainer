import { fetchPullRequestDiff, postComment } from "@/lib/github/app";
import {verifySignature} from "@/lib/github/verify-signature";
import {after} from 'next/server';
import { reviewDiff } from "@/lib/review/review-diff";
import { formatReviewComment } from "@/lib/review/format";

export const maxDuration=300;
const ACTIONS_TO_REVIEW= ["opened", "reopened", "synchronize"];

export async function POST (request:Request){
    const secret = process.env.GITHUB_WEBHOOK_SECRET;
    if(!secret){
        console.error("GITHUB_WEBHOOK_SECRET is not set");
        return Response.json({error: "Webhook not configured"}, {status:500});
    }

    const payload= await request.text();
    const signature= request.headers.get("X-Hub-Signature-256");

    if(!verifySignature(payload, signature, secret)){
        return Response.json({error:"Invalid signature"}, {status:401});
    }
    
    const event = request.headers.get("X-GitHub-Event");
    
    if(event==='ping'){
        return Response.json({message:"pong"});
    }

    if(event!=='pull_request'){
        return Response.json({error:`Ignored event: ${event}`});
    }

    const body = JSON.parse(payload);
    if(!ACTIONS_TO_REVIEW.includes(body.action)){
        return Response.json({message:`Ignored action: ${body.action}`});
    }

    const installationId=body.installation.id;
    const owner= body.repository.owner.login;
    const repo = body.repository.name;
    const pullNumber=body.number;

    after(async()=>{
        try{
            const diff= await fetchPullRequestDiff(installationId,owner, repo, pullNumber);
            const outcome= await reviewDiff(diff);

            const comment=outcome.ok ? formatReviewComment(outcome.review, outcome.skippedFiles) : `## 🤖 PR Explainer review\n\nCould not review this pull request: ${outcome.error}`;

            await postComment(installationId, owner, repo, pullNumber, comment);
            console.info(`Posted review on PR #${pullNumber} in ${owner}/${repo}`);
        }catch(error){
            console.error(`Review failed for PR #${pullNumber} in ${owner}/${repo}`, error);
        }
    });

    return Response.json({message:"Review queued"}, {status:202});
}
