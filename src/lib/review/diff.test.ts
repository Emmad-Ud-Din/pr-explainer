import { describe, it, expect } from "vitest";
import { splitDiffByFile } from "./diff";

const TWO_FILE_DIFF = [
    "diff --git a/src/api.ts b/src/api.ts",
    "+const limit = 20;",
    "diff --git a/package-lock.json b/package-lock.json",
    '+"version": "1.0.1"',
].join("\n");

describe("splitDiffByFile", () => {
    it("splits a diff into one patch per file", () => {
        const result = splitDiffByFile(TWO_FILE_DIFF);

        expect(result.map((p) => p.filename)).toEqual(["src/api.ts", "package-lock.json"]);
    });

    it("keeps each file's lines in its own patch", () => {
        const result = splitDiffByFile(TWO_FILE_DIFF);

        expect(result[0].patch).toContain("+const limit = 20;");
        expect(result[0].patch).not.toContain('package-lock');
    });

    it("does not lose the last file", () => {
        const result = splitDiffByFile(TWO_FILE_DIFF);
        const last = result[result.length - 1];

        expect(last.filename).toBe("package-lock.json");
        expect(last.patch).toContain('+"version": "1.0.1"');
    });

    it("uses the new name for renamed files", () => {
        const result = splitDiffByFile("diff --git a/old.ts b/new.ts\nsimilarity index 100%");

        expect(result[0].filename).toBe("new.ts");            
    });

    it("returns an empty array for an empty string", () => {
        expect(splitDiffByFile("")).toEqual([]);               
    });

    it("returns an empty array when there are no diff headers", () => {
        expect(splitDiffByFile("+const x = 1;")).toEqual([]);
    });

    it("handles Windows line endings", () => {
        const windowsDiff = TWO_FILE_DIFF.replaceAll("\n", "\r\n");
        const result = splitDiffByFile(windowsDiff);

        expect(result.map((p) => p.filename)).toEqual(["src/api.ts", "package-lock.json"]);
    });
});
