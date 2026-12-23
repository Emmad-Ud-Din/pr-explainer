import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "dashboard_session";
export const SESSION_DAYS = 7;

// Compares two strings in constant time, so the time taken does not reveal how much matched
function safeEqual(a: string, b: string): boolean {
    // Hash both first: timingSafeEqual needs inputs of the same length
    const hashA = createHash("sha256").update(a).digest();
    const hashB = createHash("sha256").update(b).digest();
    return timingSafeEqual(hashA, hashB);
}

export function isCorrectPassword(given: string, expected: string): boolean {
    if (expected === "") {
        return false;
    }
    return safeEqual(given, expected);
}

function sign(value: string, secret: string): string {
    return createHmac("sha256", secret).update(value).digest("hex");
}

// A token is "<expiry time>.<signature>": only someone who knows the secret can make a valid one
export function createSessionToken(now: Date, secret: string): string {
    const expiresAt = String(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    return `${expiresAt}.${sign(expiresAt, secret)}`;
}

export function isValidSessionToken(token: string | undefined, now: Date, secret: string): boolean {
    if (!token || secret === "") {
        return false;
    }
    const [expiresAt, signature] = token.split(".");
    if (!expiresAt || !signature) {
        return false;
    }
    if (!safeEqual(signature, sign(expiresAt, secret))) {
        return false;
    }
    return Number(expiresAt) > now.getTime();
}
