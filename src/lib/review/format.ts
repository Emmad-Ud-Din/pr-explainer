import type { Review, Severity } from "./schema";

export function formatLocation(file: string | null, line: number | null): string | null {
    if (file && line !== null) return `${file}:${line}`;
    if (file) return file;
    if (line !== null) return `Line ${line}`;
    return null;
}

const SEVERITY_ICONS: Record<Severity, string> = {
    high: "🔴",
    medium: "🟠",
    low: "⚪",
};

export function formatReviewComment(review: Review, skippedFiles: string[]): string {
    const lines: string[] = [];

    lines.push("## 🤖 PR Explainer review");
    lines.push("");
    lines.push("### Summary");
    lines.push(review.summary);
    lines.push("");

    lines.push(`### Risks (${review.risks.length})`);
    if (review.risks.length === 0) {
        lines.push("No likely bugs or security issues found.");
    } else {
        for (const risk of review.risks) {
            const location = formatLocation(risk.file, risk.line);
            const where = location ? ` in \`${location}\`` : "";
            lines.push(`- ${SEVERITY_ICONS[risk.severity]} **${risk.severity.toUpperCase()}: ${risk.title}**${where}`);
            lines.push(`  ${risk.explanation}`);
        }
    }

    lines.push("");
    lines.push(`### Questions for the author (${review.questions.length})`);
    if(review.questions.length===0){
        lines.push("No questions for the author");
    }else{
        for(const question of review.questions){
            lines.push(`- ${question}`);
        }
    };

    if(skippedFiles.length>0){
        lines.push("");
        lines.push(`_Skipped (not reviewed): ${skippedFiles.join(", ")}_`)
    }

    return lines.join("\n")
}
