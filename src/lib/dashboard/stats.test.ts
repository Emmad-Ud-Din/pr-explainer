import { describe, it, expect } from "vitest";
import { summarize, reviewsPerDay, dayKey } from "./stats";

const TZ = "Asia/Karachi"; // UTC+5

// Builds a row with only the fields that matter for a test
function row(overrides: Partial<Parameters<typeof summarize>[0][number]> = {}) {
    return {
        status: "reviewed" as const,
        costUsd: 0.01,
        highRisks: 0,
        mediumRisks: 0,
        lowRisks: 0,
        createdAt: new Date("2026-12-22T09:00:00Z"),
        ...overrides,
    };
}

describe("summarize", () => {
    it("counts reviews, adds up cost and risks", () => {
        const summary = summarize([
            row({ costUsd: 0.02, highRisks: 1, lowRisks: 2 }),
            row({ costUsd: 0.04, mediumRisks: 3 }),
            row({ status: "not_reviewed", costUsd: 0 }),
        ]);

        expect(summary.totalReviews).toBe(3);
        expect(summary.reviewed).toBe(2);
        expect(summary.notReviewed).toBe(1);
        expect(summary.totalCostUsd).toBeCloseTo(0.06, 6);
        expect(summary.risks).toEqual({ high: 1, medium: 3, low: 2 });
    });

    it("averages the cost over reviewed pull requests only", () => {
        const summary = summarize([row({ costUsd: 0.02 }), row({ costUsd: 0.04 }), row({ status: "not_reviewed", costUsd: 0 })]);

        expect(summary.averageCostUsd).toBeCloseTo(0.03, 6);
    });

    it("returns zeros, not NaN, when there are no reviews yet", () => {
        const summary = summarize([]);

        expect(summary).toEqual({
            totalReviews: 0, reviewed: 0, notReviewed: 0, totalCostUsd: 0, averageCostUsd: 0,
            risks: { high: 0, medium: 0, low: 0 },
        });
    });
});

describe("dayKey", () => {
    it("uses the local calendar day, not the UTC day", () => {
        // 21:00 UTC on the 21st is already 02:00 on the 22nd in Pakistan
        expect(dayKey(new Date("2026-12-21T21:00:00Z"), TZ)).toBe("2026-12-22");
        expect(dayKey(new Date("2026-12-21T21:00:00Z"), "UTC")).toBe("2026-12-21");
    });
});

describe("reviewsPerDay", () => {
    const NOW = new Date("2026-12-22T12:00:00Z");

    it("lists every day, oldest first, including days with no reviews", () => {
        const days = reviewsPerDay([], 3, NOW, TZ);

        expect(days).toEqual([
            { date: "2026-12-20", reviews: 0, costUsd: 0 },
            { date: "2026-12-21", reviews: 0, costUsd: 0 },
            { date: "2026-12-22", reviews: 0, costUsd: 0 },
        ]);
    });

    it("adds each review to its day", () => {
        const days = reviewsPerDay(
            [
                row({ createdAt: new Date("2026-12-22T05:00:00Z"), costUsd: 0.01 }),
                row({ createdAt: new Date("2026-12-22T06:00:00Z"), costUsd: 0.02 }),
                row({ createdAt: new Date("2026-12-20T06:00:00Z"), costUsd: 0.05 }),
            ],
            3,
            NOW,
            TZ,
        );

        expect(days.map((d) => d.reviews)).toEqual([1, 0, 2]);
        expect(days[2].costUsd).toBeCloseTo(0.03, 6);
    });

    it("leaves out reviews older than the chosen number of days", () => {
        const days = reviewsPerDay([row({ createdAt: new Date("2026-11-01T06:00:00Z") })], 3, NOW, TZ);

        expect(days.every((d) => d.reviews === 0)).toBe(true);
    });
});
