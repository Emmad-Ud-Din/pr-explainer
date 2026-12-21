import { describe, it, expect, vi, afterEach } from "vitest";
import { getDb } from "./index";

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("getDb", () => {
    it("fails clearly when DATABASE_URL is not set", () => {
        vi.stubEnv("DATABASE_URL", "");

        expect(() => getDb()).toThrow("DATABASE_URL must be set");
    });

    it("creates a client when DATABASE_URL is set, without connecting yet", () => {
        vi.stubEnv("DATABASE_URL", "postgresql://user:password@example.neon.tech/db");

        expect(getDb()).toBeDefined();
    });
});
