import { describe, it, expect } from "vitest";
import { reviewCostUsd, formatUsd } from "./cost";

describe("reviewCostUsd", () => {
    it("charges $4 per million input tokens", () => {
        expect(reviewCostUsd({ input_tokens: 1_000_000, output_tokens: 0 })).toBe(4);
    });

    it("charges $20 per million output tokens", () => {
        expect(reviewCostUsd({ input_tokens: 0, output_tokens: 1_000_000 })).toBe(20);
    });

    it("adds input and output together for a typical review", () => {
        // 2,950 × 4 + 840 × 20 = 11,800 + 16,800 = 28,600 → ÷ 1,000,000
        expect(reviewCostUsd({ input_tokens: 2950, output_tokens: 840 })).toBeCloseTo(0.0286, 6);
    });

    it("costs nothing when no tokens were used", () => {
        expect(reviewCostUsd({ input_tokens: 0, output_tokens: 0 })).toBe(0);
    });
});

describe("formatUsd", () => {
    it("shows three decimal places", () => {
        expect(formatUsd(0.0286)).toBe("$0.029");
    });

    it("shows amounts over a dollar normally", () => {
        expect(formatUsd(1.5)).toBe("$1.500");
    });

    it("shows tiny amounts as less than a tenth of a cent", () => {
        expect(formatUsd(0.0004)).toBe("<$0.001");
    });

    it("shows zero as $0.000, not as a tiny amount", () => {
        expect(formatUsd(0)).toBe("$0.000");
    });

    it("shows exactly $0.001 as $0.001, not as less than it", () => {
        expect(formatUsd(0.001)).toBe("$0.001");
    });
});
