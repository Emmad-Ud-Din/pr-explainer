import { describe, it, expect } from "vitest";
import { chunkPatches, splitLargePatch } from "./chunk";

// Two small files: a is 24 characters, b is 21
const A = { filename: "a", patch: "diff --git a/a b/a\n+1\n+2" };
const B = { filename: "b", patch: "diff --git a/b b/b\n+3" };

// One file with 10 added lines
const BIG = {
    filename: "big",
    patch: "diff --git a/big b/big\n" + Array.from({ length: 10 }, (_, i) => `+line ${i}`).join("\n"),
};

describe("chunkPatches", () => {
    it("puts files that fit together into one chunk", () => {
        expect(chunkPatches([A, B], 1000)).toEqual([A.patch + "\n" + B.patch]);
    });

    it("starts a new chunk when the next file does not fit", () => {
        // 24 + 1 + 21 = 46, which is over 30
        expect(chunkPatches([A, B], 30)).toEqual([A.patch, B.patch]);
    });

    it("never loses or repeats a file", () => {
        const chunks = chunkPatches([A, B, A, B], 50);

        expect(chunks.join("\n")).toBe([A.patch, B.patch, A.patch, B.patch].join("\n"));
    });

    it("counts the joining newline, so a chunk is never 1 character over the limit", () => {
        // Together they are exactly 46 characters including the "\n"
        expect(chunkPatches([A, B], 46)).toHaveLength(1);
        expect(chunkPatches([A, B], 45)).toHaveLength(2);
    });

    it("cuts a file that is too big on its own into pieces", () => {
        const chunks = chunkPatches([BIG], 50);

        expect(chunks.length).toBeGreaterThan(1);
        for (const chunk of chunks) {
            expect(chunk.length).toBeLessThanOrEqual(50);
        }
    });

    it("returns no chunks when there are no files", () => {
        expect(chunkPatches([], 1000)).toEqual([]);
    });
});

describe("splitLargePatch", () => {
    it("repeats the file header on every piece", () => {
        const pieces = splitLargePatch(BIG.patch, 50);

        for (const piece of pieces) {
            expect(piece.startsWith("diff --git a/big b/big\n")).toBe(true);
        }
    });

    it("keeps every line exactly once and in order", () => {
        const pieces = splitLargePatch(BIG.patch, 50);
        const lines = pieces.flatMap((piece) => piece.split("\n").slice(1));

        expect(lines).toEqual(BIG.patch.split("\n").slice(1));
    });

    it("keeps a single line that is longer than the limit instead of looping forever", () => {
        const patch = "diff --git a/x b/x\n+" + "y".repeat(100);

        expect(splitLargePatch(patch, 50)).toEqual([patch]);
    });
});
