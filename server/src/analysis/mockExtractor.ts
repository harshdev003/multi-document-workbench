import { randomUUID } from "node:crypto";
import type { ExtractedFact } from "../contracts.js";
import type { StoredDocument } from "../db/repository.js";
import type { FactExtractor } from "./factExtractor.js";
import { canonicalField, normalizeValue } from "./fields.js";

const KEY_VALUE = /^\s*[-*•]?\s*([A-Za-z][A-Za-z0-9 ()/&.'-]{1,48}?)\s*[:=]\s*(\S.{0,300})$/;
const OBLIGATION = /\b(shall|must|is required to|are required to|undertakes? to|agrees? to|obliged to)\b/i;
const DATE_IN_TEXT = /\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*,?\s+\d{4})\b/i;

/**
 * Deterministic, offline extractor: "Label: value" lines, obligation sentences and
 * dates mentioned in prose. Every fact keeps the exact line it came from.
 */
export class MockExtractor implements FactExtractor {
  readonly name = "mock" as const;

  async extract(doc: StoredDocument): Promise<ExtractedFact[]> {
    const facts: ExtractedFact[] = [];
    for (const chunk of doc.chunks) {
      chunk.text.split("\n").forEach((rawLine, i) => {
        const line = rawLine.trim();
        if (!line) return;
        const evidence = {
          documentId: doc.summary.id, documentName: doc.summary.name,
          chunkIndex: chunk.index, page: chunk.page, line: chunk.startLine + i, quote: line,
        };
        const kv = line.match(KEY_VALUE);
        if (kv) {
          const { field, category } = canonicalField(kv[1]!);
          const value = kv[2]!.trim();
          facts.push({ id: randomUUID(), kind: "extracted_fact", field, category, value, normalized: normalizeValue(category, field, value), evidence });
          return;
        }
        if (OBLIGATION.test(line)) {
          facts.push({ id: randomUUID(), kind: "extracted_fact", field: "Obligation", category: "obligation", value: line, normalized: line.toLowerCase(), evidence });
        }
        const d = line.match(DATE_IN_TEXT);
        if (d) {
          facts.push({ id: randomUUID(), kind: "extracted_fact", field: "Date mentioned", category: "date", value: d[1]!, normalized: normalizeValue("date", "", d[1]!), evidence });
        }
      });
    }
    return facts;
  }
}
