import Link from "next/link";
import { LoginForm } from "./login-form";

export default function LoginPage() {
    return (
        <main className="mx-auto max-w-4xl p-4 sm:p-8">
            <Link className="text-sm text-gray-500" href="/">← Home</Link>
            <h1 className="mt-2 text-3xl font-semibold">Dashboard login</h1>
            <LoginForm />
        </main>
    );
}
