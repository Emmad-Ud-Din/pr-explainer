import { Suspense } from "react";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getRecentReviews } from "@/lib/db/reviews";
import { summarize, reviewsPerDay } from "@/lib/dashboard/stats";
import { formatUsd } from "@/lib/review/cost";
import { isValidSessionToken, SESSION_COOKIE } from "@/lib/dashboard/auth";

const TIME_ZONE = "Asia/Karachi";
const DAYS = 14;
const RECENT = 10;

export default function DashboardPage() {
    return (
        <main className="mx-auto max-w-4xl p-4 sm:p-8">
            <Link className="text-sm text-gray-500" href="/">← Home</Link>
            <h1 className="mt-2 text-3xl font-semibold">Dashboard</h1>
            <Suspense fallback={<p className="mt-6 text-gray-500">Loading reviews…</p>}>
                <DashboardData />
            </Suspense>
        </main>
    );
}

async function DashboardData() {
    //read database on every visit, not once when the site is built
    await connection();
    //only someone who logged in with the dashboard password gets past this point
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!isValidSessionToken(token, new Date(), process.env.DASHBOARD_PASSWORD ?? "")) {
        redirect("/dashboard/login");
    }
    const rows = await getRecentReviews();
    const summary = summarize(rows);
    const days = reviewsPerDay(rows, DAYS, new Date(), TIME_ZONE);
    //the tallest bar is the busiest day (at least 1, so an empty chart does not divide by 0)
    const busiestDay = Math.max(1, ...days.map((day) => day.reviews));

    return (
        <div className="mt-6 flex flex-col gap-8">
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Reviews" value={String(summary.totalReviews)} />
                <Stat label="Not reviewed" value={String(summary.notReviewed)} />
                <Stat label="Total spend" value={formatUsd(summary.totalCostUsd)} />
                <Stat label="Average per review" value={formatUsd(summary.averageCostUsd)} />
            </section>

            <section>
                <h2 className="text-lg font-semibold">Reviews per day (last {DAYS} days)</h2>
                <div className="mt-3 flex h-40 items-end gap-1 border-b border-gray-300">
                    {days.map((day) => (
                        <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end" title={`${day.date}: ${day.reviews} reviews, ${formatUsd(day.costUsd)}`}>
                            {day.reviews > 0 && <span className="text-xs text-gray-500">{day.reviews}</span>}
                            <div className="w-full rounded-t bg-[#257de0]" style={{ height: `${(day.reviews / busiestDay) * 100}%` }} />
                        </div>
                    ))}
                </div>
                <div className="mt-1 flex justify-between text-xs text-gray-500">
                    <span>{days[0].date}</span>
                    <span>{days[days.length - 1].date}</span>
                </div>
            </section>

            <section>
                <h2 className="text-lg font-semibold">Risks found</h2>
                <ul className="mt-2 flex gap-6">
                    <li>High: {summary.risks.high}</li>
                    <li>Medium: {summary.risks.medium}</li>
                    <li>Low: {summary.risks.low}</li>
                </ul>
            </section>

            <section>
                <h2 className="text-lg font-semibold">Recent reviews</h2>
                {rows.length === 0 ? <p className="mt-2 text-gray-500">No reviews yet.</p> : (
                    <div className="mt-2 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-gray-500"><tr><th className="py-1 pr-3">Pull request</th><th className="pr-3">Result</th><th className="pr-3">Risks (H/M/L)</th><th className="pr-3">Cost</th><th>When</th></tr></thead>
                            <tbody>
                                {rows.slice(0, RECENT).map((row) => (
                                    <tr key={row.id} className="border-t">
                                        <td className="py-1 pr-3"><a className="underline" href={`https://github.com/${row.owner}/${row.repo}/pull/${row.pullNumber}`}>{row.repo}#{row.pullNumber}</a></td>
                                        <td className="pr-3">{row.status === "reviewed" ? "Reviewed" : "Not reviewed"}</td>
                                        <td className="pr-3">{row.highRisks}/{row.mediumRisks}/{row.lowRisks}</td>
                                        <td className="pr-3">{row.costUsd === 0 ? "–" : formatUsd(row.costUsd)}</td>
                                        <td>{row.createdAt.toLocaleString("en-GB", { timeZone: TIME_ZONE })}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

//one number card at the top of the page
function Stat({label,value}: {label:string, value:string}){
    return (
        <div className="rounded border p-3">
            <p className="text-sm text-gray-500">{label}</p>
            <p className="text-2xl font-semibold">{value}</p>
        </div>
    );
}
