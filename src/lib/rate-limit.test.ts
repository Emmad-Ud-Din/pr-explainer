import { describe, it, expect, vi, beforeEach } from "vitest";

// A fake Ratelimit: each instance answers from a list we control, and records the keys it was asked about
const { limiters } = vi.hoisted(() => ({
    limiters: [] as { prefix: string; limit: ReturnType<typeof vi.fn> }[],
}));

vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
    class Ratelimit {
        limit = vi.fn();
        constructor(options: { prefix: string }) {
            limiters.push({ prefix: options.prefix, limit: this.limit });
        }
        static slidingWindow() { return {}; }
        static fixedWindow() { return {}; }
    }
    return { Ratelimit };
});

import { allowReview } from "./rate-limit";

const visitor = () => limiters.find((l) => l.prefix === "review:visitor")!.limit;
const overall = () => limiters.find((l) => l.prefix === "review:all")!.limit;

beforeEach(() => {
    visitor().mockReset();
    overall().mockReset();
});

describe("allowReview", () => {
    it("allows a review when both limits have room", async () => {
        visitor().mockResolvedValue({ success: true });
        overall().mockResolvedValue({ success: true });

        expect(await allowReview("1.2.3.4")).toBe(true);
    });

    it("counts each visitor under their own key, and everyone under one shared key", async () => {
        visitor().mockResolvedValue({ success: true });
        overall().mockResolvedValue({ success: true });

        await allowReview("1.2.3.4");

        expect(visitor()).toHaveBeenCalledWith("1.2.3.4");
        expect(overall()).toHaveBeenCalledWith("all");
    });

    it("blocks a visitor over their limit without using up the site-wide limit", async () => {
        visitor().mockResolvedValue({ success: false, pending: Promise.resolve() });

        expect(await allowReview("1.2.3.4")).toBe(false);
        expect(overall()).not.toHaveBeenCalled();
    });

    it("blocks everyone once the site-wide daily limit is reached", async () => {
        visitor().mockResolvedValue({ success: true });
        overall().mockResolvedValue({ success: false });

        expect(await allowReview("1.2.3.4")).toBe(false);
    });

    it("passes a Redis failure on to the caller instead of allowing the review", async () => {
        visitor().mockRejectedValue(new Error("Redis is down"));

        await expect(allowReview("1.2.3.4")).rejects.toThrow("Redis is down");
    });
});
