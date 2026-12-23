"use client";

import { useActionState } from "react";
import { login } from "./actions";

export function LoginForm() {
    const [state, formAction, pending] = useActionState(login, null);

    return (
        <form action={formAction} className="mt-6 flex max-w-sm flex-col gap-3">
            <label className="flex flex-col gap-1">
                <span className="text-sm text-gray-600">Password</span>
                <input name="password" type="password" required autoFocus className="rounded border p-2" />
            </label>
            <button type="submit" disabled={pending} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">
                {pending ? "Checking…" : "Open dashboard"}
            </button>
            {state?.error && <p className="text-red-700">{state.error}</p>}
        </form>
    );
}
