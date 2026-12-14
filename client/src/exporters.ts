import type { AnalysisResult } from "./types";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** Markdown report: pastes cleanly into email, Confluence, Jira, Slack. */
export function toMarkdown(r: AnalysisResult): string {
  const docs = r.documents.filter((d) => d.status === "ready");
  const out: string[] = [`# Document analysis`, ``, `**Instruction:** ${r.instruction}`, ``, `## Summary (AI interpretation)`, r.summary.text, ``];
  if (r.discrepancies.length) {
    out.push(`## Discrepancies`, `| Severity | Field | Details | Sources |`, `|---|---|---|---|`);
    for (const d of r.discrepancies) out.push(`| ${d.severity} | ${d.field} | ${cell(d.explanation)} | ${d.facts.map((f) => f.evidence.documentName).join(", ")} |`);
    out.push("");
  }
  if (r.comparison.length) {
    out.push(`## Comparison`, `| Field | Status | ${docs.map((d) => cell(d.name)).join(" | ")} |`, `|---|---|${docs.map(() => "---").join("|")}|`);
    for (const c of r.comparison) out.push(`| ${c.field} | ${c.status.replace("_", " ")} | ${docs.map((d) => cell(c.values[d.id]?.value ?? "-")).join(" | ")} |`);
    out.push("");
  }
  if (r.missing.length) {
    out.push(`## Missing information`);
    for (const m of r.missing) out.push(`- **${m.field}**: ${m.scope === "all_documents" ? "not found in any document" : `missing in ${m.missingIn.join(", ")}`}`);
    out.push("");
  }
  out.push(`## Extracted facts`, `| Field | Value | Source | Quote |`, `|---|---|---|---|`);
  for (const f of r.facts) out.push(`| ${f.field} | ${cell(f.value)} | ${f.evidence.documentName}${f.evidence.page ? ` p.${f.evidence.page}` : ""} | ${cell(f.evidence.quote)} |`);
  return out.join("\n");
}
