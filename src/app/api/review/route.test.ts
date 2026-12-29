import {describe, it , expect, vi, beforeEach} from "vitest";

const {parse, allowReview}= vi.hoisted(()=>({parse: vi.fn(), allowReview: vi.fn()}));

// The real rate limiter needs Redis; here we decide what it answers
vi.mock("@/lib/rate-limit", ()=>({ allowReview }));

vi.mock("@anthropic-ai/sdk",()=>({
    default:class{
        messages={parse};
    },
}));

import {POST} from "./route";

function post(body:unknown, extraHeaders: Record<string, string> = {}){
    return POST(
        new Request("https://localhost/api/review", {
            method: "POST",
            headers: {"Content-Type":"application/json", ...extraHeaders},
            body: typeof body === "string"? body :JSON.stringify(body),

        }),
    );
}

const FAKE_REVIEW = {summary: "Looks fine.",risks:[],questions:[] };

beforeEach(()=>{
    parse.mockReset();
    allowReview.mockReset();
    allowReview.mockResolvedValue(true);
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

    it("tells Claude which part each chunk is when a diff is split", async () => {
        parse.mockResolvedValue({ parsed_output: FAKE_REVIEW, usage: { input_tokens: 0, output_tokens: 0 } });
        const twoChunks = [1, 2].map((n) => `diff --git a/f${n}.js b/f${n}.js\n+${"x".repeat(60_000)}`).join("\n");

        const response = await post({ diff: twoChunks });

        expect(response.status).toBe(200);
        expect(parse).toHaveBeenCalledTimes(2);
        const sentTexts = parse.mock.calls.map((call) => call[0].messages[0].content);
        expect(sentTexts[0]).toContain("This is part 1 of 2");
        expect(sentTexts[1]).toContain("This is part 2 of 2");
    });

    it("adds no part note when the diff fits in one request", async () => {
        parse.mockResolvedValue({ parsed_output: FAKE_REVIEW, usage: { input_tokens: 0, output_tokens: 0 } });

        await post({ diff: "diff --git a/a.ts b/a.ts\n+const x = 1;" });

        expect(parse.mock.calls[0][0].messages[0].content).not.toContain("This is part");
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

describe("POST /api/review rate limiting", ()=>{
    it("returns 429 and does not call Claude when the visitor is over the limit", async()=>{
        allowReview.mockResolvedValue(false);

        const response = await post({diff: "+const x = 1;"});

        expect(response.status).toBe(429);
        expect((await response.json()).error).toContain("Too many reviews");
        expect(parse).not.toHaveBeenCalled();
    });

    it("returns 503 and does not call Claude when the rate limiter fails", async()=>{
        vi.spyOn(console, "error").mockImplementation(()=>{});
        allowReview.mockRejectedValue(new Error("Redis is down"));

        const response = await post({diff: "+const x = 1;"});

        expect(response.status).toBe(503);
        expect(parse).not.toHaveBeenCalled();
    });

    it("does not count a request that is not valid JSON", async()=>{
        await post("{not json");

        expect(allowReview).not.toHaveBeenCalled();
    });

    it("does not count a request without a diff string", async()=>{
        await post({diff: 42});

        expect(allowReview).not.toHaveBeenCalled();
    });

    it("identifies the visitor by the first address in x-forwarded-for", async()=>{
        parse.mockResolvedValue({parsed_output: FAKE_REVIEW, usage:{}});

        await post({diff: "+const x = 1;"}, {"x-forwarded-for": "203.0.113.7, 10.0.0.1, 10.0.0.2"});

        expect(allowReview).toHaveBeenCalledWith("203.0.113.7");
    });

    it("uses one shared id when the header is missing", async()=>{
        parse.mockResolvedValue({parsed_output: FAKE_REVIEW, usage:{}});

        await post({diff: "+const x = 1;"});

        expect(allowReview).toHaveBeenCalledWith("unknown");
    });
});
