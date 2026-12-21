import { describe, it, expect } from "vitest";
import { partNote } from "./review-diff";

describe("partNote", () => {
    it("adds nothing when the whole diff fits in one part", () => {
        expect(partNote(1, 1)).toBe("");
    });

    it("says which part this is and how many there are", () => {
        expect(partNote(2, 3)).toContain("This is part 2 of 3");
    });

    it("tells Claude not to ask about code in the other parts", () => {
        const note = partNote(1, 2);

        expect(note).toContain("The other parts are reviewed separately");
        expect(note).toContain("Do not report or ask about code that is cut off or not shown");
    });

    it("ends with a blank line so it is separated from the diff", () => {
        expect(partNote(1, 2).endsWith("\n\n")).toBe(true);
    });
});
