import {describe, it , expect, vi, beforeEach} from "vitest";

const {parse}= vi.hoisted(()=>({parse: vi.fn()}));

vi.mock("@anthropic-ai/sdk",()=>({
    default:class{
        messages={parse};
    },
}));

import {POST} from "./route";

function post(body:unknown){
    return POST(
        new Request("https://localhost/api/review", {
            method: "POST",
            headers: {"Content-Type":"application/json"},
            body: typeof body === "string"? body :JSON.stringify(body),

        }),
    );
}

const FAKE_REVIEW = {summary: "Looks fine.",risks:[],questions:[] };

beforeEach(()=>{
    parse.mockReset();
});

describe("POST /api/review", ()=>{
    it("returns 400 and does not call claude when the body is not JSON", async()=>{
        const response= await post("{not json");

        expect(response.status).toBe(400);
        expect(parse).not.toHaveBeenCalled();
    });

    it("returns 400 when the diff is empty", async()=>{
        const response= await post({diff:"  "});

        expect(response.status).toBe(400);
        expect(parse).not.toHaveBeenCalled();
    });

    it("returns 413 for a diff over the size limit", async()=>{
        const response= await post({diff: "x".repeat(100_001)});

        expect(response.status).toBe(413);
        expect(parse).not.toHaveBeenCalled();
    });

    it("explains how large the diff is and what the limit is", async () => {
        const response = await post({ diff: "x".repeat(100_001) });
        const body = await response.json();

        expect(body.error).toContain("100,001");
        expect(body.error).toContain("100,000");
    });

    it("returns 422 and does not call Claude when every file is skipped", async()=>{
        const response= await post({
            diff: "diff --git a/package-lock.json b/package-lock.json\n+{}",
        });

        expect(response.status).toBe(422);
        expect(parse).not.toHaveBeenCalled();
    });

    it("sends only reviewable files to Claude", async()=>{
        parse.mockResolvedValue({parsed_output: FAKE_REVIEW,usage:{}});

        const response = await post({
            diff: [
                "diff --git a/src/a.ts b/src/a.ts",
                "+const x = 1;",
                "diff --git a/package-lock.json b/package-lock.json",
                "+{}",
            ].join("\n"),
        });

        expect(response.status).toBe(200);

        const body= await response.json();
        expect(body.skippedFiles).toEqual(["package-lock.json"]);

        const sentText= parse.mock.calls[0][0].messages[0].content;
        expect(sentText).toContain("src/a.ts");
        expect(sentText).not.toContain("package-lock.json");
    });

    it("returns 502 when Claude cannot be reached", async()=>{
        vi.spyOn(console, "error").mockImplementation(()=>{});
        parse.mockRejectedValue(new Error("network down"));

        const response = await post ({diff: "+const x = 1;"});

        expect(response.status).toBe(502);
    })

    it("returns 502 when the answer does not match the schema", async()=>{
        parse.mockResolvedValue({parsed_output:null, usage:{}});

        const response=await post({diff: "+const x = 1;"});

        expect(response.status).toBe(502);
    });
})
