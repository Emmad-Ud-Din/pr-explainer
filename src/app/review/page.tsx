import { ReviewForm } from "./review-form";
import Link from "next/link";
export default function ReviewPage(){
    return (
        <main className="mx-auto max-w-3xl p-8">
            <Link className="text-sm text-gray-500" href="/">
            ← Home
            </Link>
            <h1 className="text-3xl font-semibold">Review a diff</h1>
            <ReviewForm />
        </main>
    );
}
