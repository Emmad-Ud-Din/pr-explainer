import { describe, it, expect, vi, beforeEach } from "vitest";

// A fake database client that records what is inserted
const { insert, values, select, from, orderBy, limit } = vi.hoisted(() => {
    const values = vi.fn();
    const insert = vi.fn(() => ({ values }));
    // select().from(table).orderBy(...).limit(n) returns the rows
    const limit = vi.fn(async () => [{ id: 1 }]);
    const orderBy = vi.fn(() => ({ limit }));
    const from = vi.fn(() => ({ orderBy }));
    const select = vi.fn(() => ({ from }));
    return { insert, values, select, from, orderBy, limit };
});
vi.mock("./index", () => ({ getDb: () => ({ insert, select }) }));

import { reviewedRow, notReviewedRow, saveReview, getRecentReviews } from "./reviews";
import { reviews } from "./schema";
import type { Review } from "@/lib/review/schema";

const COMMIT = { owner: "o", repo: "r", pullNumber: 7, headSha: "abc1234" };

function risk(severity: "high" | "medium" | "low"): Review["risks"][number] {
    return { file: "a.js", line: null, severity, title: "t", explanation: "e" };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe("reviewedRow", () => {
    it("counts the risks by severity", () => {
        const review: Review = {
            summary: "s",
            risks: [risk("high"), risk("medium"), risk("medium"), risk("low")],
            questions: [],
        };

        const row = reviewedRow(COMMIT, review, 2, 0.05);

        expect(row).toEqual({
            ...COMMIT,
            status: "reviewed",
            parts: 2,
            highRisks: 1,
            mediumRisks: 2,
            lowRisks: 1,
            costUsd: 0.05,
        });
    });

    it("counts zero for a review with no risks", () => {
        const row = reviewedRow(COMMIT, { summary: "s", risks: [], questions: [] }, 1, 0.01);

        expect([row.highRisks, row.mediumRisks, row.lowRisks]).toEqual([0, 0, 0]);
    });
});

describe("notReviewedRow", () => {
    it("records the reason and no cost", () => {
        const row = notReviewedRow(COMMIT, "This diff is too large to review.");

        expect(row).toEqual({ ...COMMIT, status: "not_reviewed", error: "This diff is too large to review." });
    });
});

describe("saveReview", () => {
    it("inserts the row into the reviews table", async () => {
        const row = notReviewedRow(COMMIT, "empty");

        await saveReview(row);

        expect(insert).toHaveBeenCalledWith(reviews);
        expect(values).toHaveBeenCalledWith(row);
    });
});

describe("getRecentReviews", () => {
    it("reads the reviews table, newest first, up to the limit", async () => {
        const rows = await getRecentReviews(50);

        expect(from).toHaveBeenCalledWith(reviews);
        expect(orderBy).toHaveBeenCalledTimes(1);
        expect(limit).toHaveBeenCalledWith(50);
        expect(rows).toEqual([{ id: 1 }]);
    });

    it("reads at most 500 reviews by default", async () => {
        await getRecentReviews();

        expect(limit).toHaveBeenCalledWith(500);
    });
});
