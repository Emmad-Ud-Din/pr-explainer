import { describe, it, expect, vi, beforeEach } from "vitest";

// A fake database client that records what is inserted
const { insert, values } = vi.hoisted(() => {
    const values = vi.fn();
    const insert = vi.fn(() => ({ values }));
    return { insert, values };
});
vi.mock("./index", () => ({ getDb: () => ({ insert }) }));

import { reviewedRow, notReviewedRow, saveReview } from "./reviews";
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
