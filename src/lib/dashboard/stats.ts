import type { ReviewRow } from "../db/schema";

//only the columns the dashboard numbers need
type StatsRow = Pick<ReviewRow, "status" | "costUsd" | "highRisks" | "mediumRisks" | "lowRisks" | "createdAt">;

export type Summary = {
    totalReviews: number;
    reviewed: number;
    notReviewed: number;
    totalCostUsd: number;
    averageCostUsd: number;
    risks: { high: number, medium: number, low: number };
};

//totals for the cards at the top of the dashboard
export function summarize(rows: StatsRow[]): Summary {
    const reviewedRows = rows.filter((row) => row.status === "reviewed");
    const totalCostUsd = rows.reduce((total, row) => total + row.costUsd, 0);

    return {
        totalReviews: rows.length,
        reviewed: reviewedRows.length,
        notReviewed: rows.length - reviewedRows.length,
        totalCostUsd,
        //no reviews yet: 0, not 0 /0 which is nan
        averageCostUsd: reviewedRows.length === 0 ? 0 : totalCostUsd / reviewedRows.length,
        risks: {
            high: rows.reduce((total, row) => total + row.highRisks, 0),
            medium: rows.reduce((total, row) => total + row.mediumRisks, 0),
            low: rows.reduce((total, row) => total + row.lowRisks, 0),
        },
    };
}

export type DayStats = { date: string; reviews: number; costUsd: number };

// "2026-12-22" for a moment in time, as the calendar day in the given time zone
export function dayKey(moment: Date, timeZone: string): string {
    return moment.toLocaleDateString("en-CA", { timeZone });
}

// One entry per day for the last `days` days (oldest first), including days with no reviews
export function reviewsPerDay(rows: StatsRow[], days: number, now: Date, timeZone: string): DayStats[] {
    const result: DayStats[] = [];
    // Start `days - 1` days ago and count down to today, so the oldest day comes first
    for (let i = days - 1; i >=0; i--) {
        const moment = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
        result.push({ date: dayKey(moment, timeZone), reviews: 0, costUsd: 0 });
    }

    for (const row of rows) {
        const day = result.find((entry) => entry.date === dayKey(row.createdAt, timeZone));
        // Reviews older than the chosen days have no entry, so they are left out
        if (day) {
            day.reviews += 1;
            day.costUsd += row.costUsd;
        }
    }

    return result;
}
