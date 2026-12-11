import { App } from "octokit";
import { readReviewedSha } from "@/lib/review/format";

export type ReviewComment = {
    id: number;
    reviewedSha: string | null;
};

function getApp(): App {
    const appId = process.env.GITHUB_APP_ID;
    const keyBase64 = process.env.GITHUB_APP_PRIVATE_KEY_BASE64;
    if (!appId || !keyBase64) {
        throw new Error("GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY_BASE64 must be set");
    }

    const privateKey = Buffer.from(keyBase64, "base64").toString("utf-8");
    return new App({ appId, privateKey });
}

export async function fetchPullRequestDiff(
    installationId: number,
    owner: string,
    repo: string,
    pullNumber: number,
): Promise<string> {
    const octokit = await getApp().getInstallationOctokit(installationId);

    const { data } = await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
        owner,
        repo,
        pull_number: pullNumber,
        mediaType: { format: "diff" },
    });

    return data as unknown as string;
}

// Finds the review comment our app already posted on this PR, if any
export async function findReviewComment(
    installationId: number,
    owner: string,
    repo: string,
    pullNumber: number,
): Promise<ReviewComment | null> {
    const octokit = await getApp().getInstallationOctokit(installationId);

    // Every comment on the PR, across all pages
    const comments = await octokit.paginate("GET /repos/{owner}/{repo}/issues/{issue_number}/comments", {
        owner,
        repo,
        issue_number: pullNumber,
        per_page: 100,
    });

    const appId = Number(process.env.GITHUB_APP_ID);

    // Ours = written by our app AND contains a valid review marker
    const ours = comments.find(
        (comment) =>
            comment.performed_via_github_app?.id === appId &&
            readReviewedSha(comment.body ?? "") !== null,
    );

    if (!ours) {
        return null;
    }

    return {
        id: Number(ours.id),
        reviewedSha: readReviewedSha(ours.body ?? ""),
    };
}

export async function postComment(
    installationId: number,
    owner: string,
    repo: string,
    pullNumber: number,
    body: string,
): Promise<void> {
    const octokit = await getApp().getInstallationOctokit(installationId);

    await octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
        owner,
        repo,
        issue_number: pullNumber,
        body,
    });
}

// Replaces the text of an existing comment
export async function updateComment(
    installationId: number,
    owner: string,
    repo: string,
    commentId: number,
    body: string,
): Promise<void> {
    const octokit = await getApp().getInstallationOctokit(installationId);

    await octokit.request("PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}", {
        owner,
        repo,
        comment_id: commentId,
        body,
    });
}

export async function getPullRequestHeadSha(
    installationId:number,
    owner:string,
    repo:string,
    pullNumber:number,
): Promise<string>{

    const octokit = await getApp().getInstallationOctokit(installationId);

    const {data} = await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}",{
        owner, 
        repo,
        pull_number: pullNumber,
    });

    return data.head.sha;
}
