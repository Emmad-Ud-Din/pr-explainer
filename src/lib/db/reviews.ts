import type { Review } from "@/lib/review/schema"
import { getDb } from "./index"
import { desc } from "drizzle-orm"
import {reviews, type NewReviewRow, type ReviewRow} from "./schema"

//which pull request and commit a review belongs to
export type ReviewedCommit={
    owner:string;
    repo:string;
    pullNumber:number;
    headSha:string;
};

//builds a row for pull request that claude reviewed    
export function reviewedRow(commit:ReviewedCommit, review:Review, parts:number, costUsd:number): NewReviewRow{
    return{
        ...commit,
        status:"reviewed",
        parts,
        highRisks: review.risks.filter((risk)=>risk.severity==="high").length,
        mediumRisks:review.risks.filter((risk)=>risk.severity==="medium").length,
        lowRisks:review.risks.filter((risk)=>risk.severity==="low").length,
        costUsd,
    };
}

//builds a row for a pull request that could not be reviewed (too large, empty or generated files only)
export function notReviewedRow(commit:ReviewedCommit, error:string):NewReviewRow{
    return {
        ...commit, status:"not_reviewed", error
    };
}

//saves one row in the reviews table
export async function saveReview(row:NewReviewRow):Promise<void>{
    await getDb().insert(reviews).values(row);
}

//the most recent reviews, newest first (for the dashboard)
export async function getRecentReviews(limit = 500): Promise<ReviewRow[]> {
    return getDb().select().from(reviews).orderBy(desc(reviews.createdAt)).limit(limit);
}
