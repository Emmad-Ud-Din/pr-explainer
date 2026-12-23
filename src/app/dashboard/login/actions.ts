"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSessionToken, isCorrectPassword, SESSION_COOKIE, SESSION_DAYS } from "@/lib/dashboard/auth";

export type LoginState = { error: string } | null;

// Runs on the server when the login form is sent
export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
    const password = formData.get("password");
    const expected = process.env.DASHBOARD_PASSWORD ?? "";

    if (typeof password !== "string" || !isCorrectPassword(password, expected)) {
        return { error: "Wrong password." };
    }

    (await cookies()).set(SESSION_COOKIE, createSessionToken(new Date(), expected), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/dashboard",
        maxAge: SESSION_DAYS * 24 * 60 * 60,
    });
    redirect("/dashboard");
}
