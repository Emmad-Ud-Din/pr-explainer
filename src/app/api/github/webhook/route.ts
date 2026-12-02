import {verifySignature} from "@/lib/github/verify-signature";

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

    console.info(
        `Pull request #${body.number} in ${body.repository.full_name} needs a review (${body.action})`,
    );

    return Response.json({message:"Review queued"}, {status:202});
}
