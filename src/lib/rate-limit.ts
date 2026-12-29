import {Ratelimit} from "@upstash/ratelimit"
import { Redis } from "@upstash/redis"

const redis= new Redis({
    url: process.env.KV_REST_API_URL??"",
    token: process.env.KV_REST_API_TOKEN??"",
});

//5 reviews per hour for each visitor
const perVisitor= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5 , "60 m"),
    prefix:"review:visitor",
});

// 50 reviews per day across all visitors, to cap the daily cost
const overall= new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(50, "1440 m"),
    prefix: 'review:all',
});

//true if this visitor may run a review now
export async function allowReview(visitorId:string):Promise<boolean>{
    const visitor = await perVisitor.limit(visitorId);
    if(!visitor.success){
        return false;
    }
    const all= await overall.limit("all");
    return all.success;
}
