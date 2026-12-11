import { describe, it, expect } from "vitest";
import { formatLocation, formatReviewComment, readReviewedSha, reviewMarker } from "./format";
import type { Review } from "./schema";

const REVIEW: Review = {
    summary: "Adds a sum function.",
    risks: [
        { file: "sum.ts", line: 3, severity: "high", title: "Off-by-one in loop", explanation: "<= reads past the end." },
        { file: null, line: null, severity: "low", title: "No input check", explanation: "items could be undefined." },
    ],
    questions: ["Is an empty array valid?"],
};

const COST = 0.0286;

describe("formatReviewComment", () => {
    it("shows the review cost in small text", () => {
        const comment = formatReviewComment(REVIEW, [], COST);

        expect(comment).toContain("<sub>Review cost: $0.029</sub>");
    });

    it("puts the cost at the very end of the comment", () => {
        const comment = formatReviewComment(REVIEW, ["package-lock.json"], COST);

        expect(comment.endsWith("<sub>Review cost: $0.029</sub>")).toBe(true);
    });

    it("starts with the review heading", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment.startsWith("## 🤖 PR Explainer review\n")).toBe(true);
    });

    it("includes the summary", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment).toContain("### Summary\nAdds a sum function.");
    });

    it("shows each risk with its icon, severity, title and location", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment).toContain("### Risks (2)");
        expect(comment).toContain("- 🔴 **HIGH: Off-by-one in loop** in `sum.ts:3`\n");
    });

    it("indents the explanation under its risk", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment).toContain("in `sum.ts:3`\n  <= reads past the end.");
    });

    it("leaves out the location when there is none", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment).toContain("- ⚪ **LOW: No input check**\n");
    });

    it("says no issues were found when there are no risks", () => {
        const comment = formatReviewComment({ ...REVIEW, risks: [] }, [], COST);
        expect(comment).toContain("### Risks (0)\nNo likely bugs or security issues found.");
    });

    it("lists the questions for the author", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment).toContain("### Questions for the author (1)\n- Is an empty array valid?");
    });

    it("says there are no questions when the list is empty", () => {
        const comment = formatReviewComment({ ...REVIEW, questions: [] }, [], COST);
        expect(comment).toContain("No questions for the author");
    });

    it("lists skipped files", () => {
        const comment = formatReviewComment(REVIEW, ["package-lock.json", "yarn.lock"], COST);
        expect(comment).toContain("_Skipped (not reviewed): package-lock.json, yarn.lock_");
    });

    it("has no skipped line when nothing was skipped", () => {
        const comment = formatReviewComment(REVIEW, [], COST);
        expect(comment).not.toContain("Skipped");
    });
});

describe("formatLocation", () => {
    it("shows file and line together", () => {
        expect(formatLocation("sum.ts", 3)).toBe("sum.ts:3");
    });

    it("shows just the file when there is no line", () => {
        expect(formatLocation("sum.ts", null)).toBe("sum.ts");
    });

    it("shows just the line when there is no file", () => {
        expect(formatLocation(null, 3)).toBe("Line 3");
    });

    it("returns null when there is neither", () => {
        expect(formatLocation(null, null)).toBeNull();
    });
});

describe("review marker", () => {
    it("writes a marker containing the SHA", () => {
        expect(reviewMarker("abc123")).toBe("<!-- pr-explainer sha=abc123 -->");
    });

    it("reads the SHA back from a comment", () => {
        const comment = "## 🤖 PR Explainer review\n\nSome review text.\n\n" + reviewMarker("abc123");
        expect(readReviewedSha(comment)).toBe("abc123");
    });

    it("reads a full 40-character SHA", () => {
        const sha = "a3f9c21e4b5d6f708192a3b4c5d6e7f809a1b2c3";
        expect(readReviewedSha(reviewMarker(sha))).toBe(sha);
    });

    it("returns null when there is no marker", () => {
        expect(readReviewedSha("Looks good to me!")).toBeNull();
    });

    it("ignores a marker with an invalid SHA", () => {
        expect(readReviewedSha("<!-- pr-explainer sha=not-a-sha -->")).toBeNull();
    });
});
