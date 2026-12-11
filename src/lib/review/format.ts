import type { Review, Severity } from "./schema";
import { formatUsd } from "./cost";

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

export function formatReviewComment(review: Review, skippedFiles: string[], costUsd:number): string {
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

    lines.push("");
    lines.push(`<sub>Review cost: ${formatUsd(costUsd)}</sub>`);

    return lines.join("\n")
}

// Writes the hidden marker that records which commit a comment reviewed
export function reviewMarker(sha: string): string {
    return `<!-- pr-explainer sha=${sha} -->`;
}

// Reads the reviewed commit back out of a comment, or null if the comment has no marker
export function readReviewedSha(commentBody: string): string | null {
    const match = commentBody.match(/<!-- pr-explainer sha=([0-9a-f]+) -->/);
    return match ? match[1] : null;
}
