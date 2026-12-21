import { describe, it, expect } from "vitest";
import { mergeReviews } from "./merge";
import type { Review } from "./schema";

// Builds a risk with only the fields that matter for a test
function risk(title: string, severity: "high" | "medium" | "low"): Review["risks"][number] {
    return { file: "a.ts", line: null, severity, title, explanation: "..." };
}

const PART_1: Review = {
    summary: "Adds a login form.",
    risks: [risk("Low risk in part 1", "low"), risk("High risk in part 1", "high")],
    questions: ["Are there tests?", "Is the password hashed?"],
};

const PART_2: Review = {
    summary: "Adds a sessions table.",
    risks: [risk("Medium risk in part 2", "medium"), risk("High risk in part 2", "high")],
    questions: ["Are there tests?", "How long do sessions last?"],
};

describe("mergeReviews", () => {
    it("returns a single review unchanged", () => {
        expect(mergeReviews([PART_1])).toBe(PART_1);
    });

    it("labels each part's summary", () => {
        const merged = mergeReviews([PART_1, PART_2]);

        expect(merged.summary).toBe("**Part 1:** Adds a login form.\n\n**Part 2:** Adds a sessions table.");
    });

    it("keeps every risk from every part", () => {
        const merged = mergeReviews([PART_1, PART_2]);

        expect(merged.risks).toHaveLength(4);
    });

    it("puts the most serious risks first, keeping the parts' order within a severity", () => {
        const merged = mergeReviews([PART_1, PART_2]);

        expect(merged.risks.map((r) => r.title)).toEqual([
            "High risk in part 1",
            "High risk in part 2",
            "Medium risk in part 2",
            "Low risk in part 1",
        ]);
    });

    it("removes duplicate questions", () => {
        const merged = mergeReviews([PART_1, PART_2]);

        expect(merged.questions).toEqual([
            "Are there tests?",
            "Is the password hashed?",
            "How long do sessions last?",
        ]);
    });

    it("keeps at most 5 questions", () => {
        const many = (prefix: string): Review => ({
            summary: "...",
            risks: [],
            questions: [1, 2, 3, 4].map((n) => `${prefix} question ${n}?`),
        });

        const merged = mergeReviews([many("First"), many("Second")]);

        expect(merged.questions).toHaveLength(5);
        expect(merged.questions[0]).toBe("First question 1?");
    });
});
