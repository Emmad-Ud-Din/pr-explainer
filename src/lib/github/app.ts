import {App} from "octokit";

function getApp():App{
    const appId=process.env.GITHUB_APP_ID;
    const keyBase64=process.env.GITHUB_APP_PRIVATE_KEY_BASE64;
    if(!appId||!keyBase64){
        throw new Error ('GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY_BASE64 must be set');
    }

    const privateKey=Buffer.from(keyBase64, 'base64').toString("utf-8");
    return new App({appId, privateKey});
}

export async function fetchPullRequestDiff(
    installationId:number,
    owner:string,
    repo:string,
    pullNumber:number
):Promise<string>{
    const octokit=await getApp().getInstallationOctokit(installationId);

    const{data}=await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}",{
        owner,
        repo,
        pull_number:pullNumber,
        mediaType:{format:"diff"},
    });

    return data as unknown as string;
}

export async function postComment(
    installationId:number,
    owner:string,
    repo:string,
    pullNumber:number,
    body:string,
):Promise<void>{
    const octokit= await getApp().getInstallationOctokit(installationId);

    await octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
        owner,
        repo, 
        issue_number:pullNumber,
        body,
    });

}
