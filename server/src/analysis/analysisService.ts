import { randomUUID } from "node:crypto";
import type { AnalysisResult, DocumentInsight, ExtractedFact, FieldCategory } from "../contracts.js";
import type { Repository, StoredDocument } from "../db/repository.js";
import { AppError } from "../errors.js";
import { compareDocuments } from "./comparator.js";
import type { FactExtractor } from "./factExtractor.js";
import { focusFromInstruction } from "./focus.js";
import { MockExtractor } from "./mockExtractor.js";

/**
 * Pipeline: (1) extract facts from each document independently, (2) compare them
 * collectively in code, (3) filter to what the instruction asks about, (4) summarise.
 * Facts (verbatim, cited) and interpretations (discrepancies, summary) are kept separate.
 */
export class AnalysisService {
  private readonly fallback = new MockExtractor();
  constructor(private readonly repo: Repository, private readonly extractor: FactExtractor) {}

  async analyse(documentIds: string[], instruction: string): Promise<AnalysisResult> {
    const all = this.repo.getDocuments(documentIds);
    if (all.length !== documentIds.length) throw new AppError("NOT_FOUND", "One or more documents were not found", 404);
    const docs = all.filter((d) => d.summary.status === "ready");
    const warnings = all.filter((d) => d.summary.status === "failed").map((d) => `${d.summary.name} was skipped: ${d.summary.error}`);
    warnings.push(...docs.filter((d) => d.summary.truncated).map((d) => `${d.summary.name} is very large - only the first part was analysed.`));
    if (!docs.length) throw new AppError("VALIDATION_ERROR", "None of the selected documents could be read", 422);

    let extractorName: AnalysisResult["extractor"] = this.extractor.name;
    const facts: ExtractedFact[] = [];
    for (const d of docs) {
      try {
        facts.push(...(await this.extractor.extract(d)));
      } catch (err) {
        if (this.extractor.name === "mock") throw err;
        console.warn(`[analysis] LLM extraction failed for ${d.summary.name}, using offline extractor:`, (err as Error).message);
        facts.push(...(await this.fallback.extract(d)));
        extractorName = "mock-fallback";
      }
    }

    const summaries = docs.map((d) => d.summary);
    const focus = focusFromInstruction(instruction);
    const inFocus = (c: FieldCategory) => !focus.length || focus.includes(c);
    const { comparison, discrepancies, missing } = compareDocuments(summaries, facts);

    const result: AnalysisResult = {
      id: randomUUID(),
      instruction,
      focus,
      createdAt: new Date().toISOString(),
      extractor: extractorName,
      documents: all.map((d) => d.summary),
      perDocument: docs.map((d) => insight(d, facts)),
      facts: facts.filter((f) => inFocus(f.category)),
      comparison: comparison.filter((r) => inFocus(r.category)),
      discrepancies: discrepancies.filter((x) => inFocus(x.category)),
      missing: missing.filter((m) => inFocus(m.category)),
      summary: { kind: "interpretation", text: "", basedOnDocuments: summaries.map((s) => s.name) },
      warnings,
    };
    result.summary.text = summarise(result);
    this.repo.saveAnalysis(result, documentIds);
    return result;
  }
}

function insight(d: StoredDocument, facts: ExtractedFact[]): DocumentInsight {
  const own = facts.filter((f) => f.evidence.documentId === d.summary.id);
  const categories = [...new Set(own.map((f) => f.category))];
  const key = own.filter((f) => f.category !== "obligation" && f.field !== "Date mentioned").slice(0, 3).map((f) => `${f.field}: ${f.value}`);
  return {
    documentId: d.summary.id, documentName: d.summary.name, factCount: own.length, categories,
    summary: own.length ? `${own.length} facts extracted${key.length ? ` - e.g. ${key.join("; ")}` : ""}.` : "No structured facts were found in this document.",
  };
}

function summarise(r: AnalysisResult): string {
  const n = r.perDocument.length;
  const high = r.discrepancies.filter((d) => d.severity === "high");
  const matched = r.comparison.filter((c) => c.status === "match").length;
  const parts = [`Reviewed ${n} document${n === 1 ? "" : "s"}${r.focus.length ? ` focusing on ${r.focus.join(", ")}` : ""}.`];
  parts.push(`${matched} field${matched === 1 ? "" : "s"} agree across documents; ${r.discrepancies.length} discrepanc${r.discrepancies.length === 1 ? "y" : "ies"} found${high.length ? ` (${high.length} high severity: ${high.map((d) => d.field).join(", ")})` : ""}.`);
  const missingAll = r.missing.filter((m) => m.scope === "all_documents").map((m) => m.field);
  if (missingAll.length) parts.push(`Not found in any document: ${missingAll.join(", ")}.`);
  const obligations = r.facts.filter((f) => f.category === "obligation").length;
  if (obligations) parts.push(`${obligations} obligation statement${obligations === 1 ? "" : "s"} identified.`);
  parts.push(high.length ? "Recommend manual review of the high-severity items before proceeding." : "No high-severity issues detected.");
  return parts.join(" ");
}
