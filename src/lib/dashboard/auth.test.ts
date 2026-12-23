import { describe, it, expect } from "vitest";
import { createSessionToken, isCorrectPassword, isValidSessionToken, SESSION_DAYS } from "./auth";

const SECRET = "correct-horse";
const NOW = new Date("2026-12-22T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

describe("isCorrectPassword", () => {
    it("accepts the right password", () => {
        expect(isCorrectPassword("correct-horse", SECRET)).toBe(true);
    });

    it("rejects a wrong password, including one of a different length", () => {
        expect(isCorrectPassword("correct-hors", SECRET)).toBe(false);
        expect(isCorrectPassword("wrong", SECRET)).toBe(false);
    });

    it("rejects everything when no password is configured", () => {
        expect(isCorrectPassword("", "")).toBe(false);
    });
});

describe("session tokens", () => {
    it("accepts a token it created", () => {
        const token = createSessionToken(NOW, SECRET);

        expect(isValidSessionToken(token, NOW, SECRET)).toBe(true);
    });

    it(`expires after ${SESSION_DAYS} days`, () => {
        const token = createSessionToken(NOW, SECRET);

        expect(isValidSessionToken(token, new Date(NOW.getTime() + (SESSION_DAYS - 1) * DAY), SECRET)).toBe(true);
        expect(isValidSessionToken(token, new Date(NOW.getTime() + (SESSION_DAYS + 1) * DAY), SECRET)).toBe(false);
    });

    it("rejects a token whose expiry time was changed", () => {
        const [, signature] = createSessionToken(NOW, SECRET).split(".");
        const later = String(NOW.getTime() + 365 * DAY);

        expect(isValidSessionToken(`${later}.${signature}`, NOW, SECRET)).toBe(false);
    });

    it("rejects a token signed with a different secret", () => {
        const token = createSessionToken(NOW, "another-secret");

        expect(isValidSessionToken(token, NOW, SECRET)).toBe(false);
    });

    it("rejects a missing or malformed token", () => {
        expect(isValidSessionToken(undefined, NOW, SECRET)).toBe(false);
        expect(isValidSessionToken("", NOW, SECRET)).toBe(false);
        expect(isValidSessionToken("not-a-token", NOW, SECRET)).toBe(false);
    });

    it("rejects every token when no password is configured", () => {
        const token = createSessionToken(NOW, "");

        expect(isValidSessionToken(token, NOW, "")).toBe(false);
    });
});
