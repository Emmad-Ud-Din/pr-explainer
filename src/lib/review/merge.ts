import type {Review, Severity} from "./schema";

//most serious first: a smaller number sorts earlier
const SEVERITY_ORDER:Record<Severity,number>= {high:0, medium:1, low:2};

const MAX_QUESTIONS=5;

//combines the reviews of several chunks into one review
export function mergeReviews(reviews:Review[]):Review{
    //only one chunk: nothing to merge
    if(reviews.length===1){
        return reviews[0];
    }

    const summary = reviews.map((review,index)=>`**Part ${index+1}:** ${review.summary}`).join("\n\n");
    
    const risks= reviews.flatMap((review)=>review.risks).sort((a,b)=>SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

    const questions= [...new Set(reviews.flatMap((review)=>review.questions))].slice(0,MAX_QUESTIONS);

    return { summary, risks, questions };
}
