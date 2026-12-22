import { pgTable, serial, text, integer, doublePrecision, timestamp } from "drizzle-orm/pg-core";

export const reviews = pgTable("reviews", {
    id: serial("id").primaryKey(),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    pullNumber: integer("pull_number").notNull(),
    headSha: text("head_sha").notNull(),
    // "reviewed" = Claude reviewed it; "not_reviewed" = too large, empty or only generated files
    status: text("status", { enum: ["reviewed", "not_reviewed"] }).notNull(),
    parts: integer("parts").notNull().default(0),
    highRisks: integer("high_risks").notNull().default(0),
    mediumRisks: integer("medium_risks").notNull().default(0),
    lowRisks: integer("low_risks").notNull().default(0),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Types Drizzle works out from the table: a row read back, and a row to insert
export type ReviewRow = typeof reviews.$inferSelect;
export type NewReviewRow = typeof reviews.$inferInsert;
