import { randomUUID } from "node:crypto";
import type { ComparisonRow, Discrepancy, DocumentSummary, ExtractedFact, FieldCategory, MissingItem } from "../contracts.js";
import { canonicalField, EXPECTED_FIELDS, similarity } from "./fields.js";

const SEVERITY: Record<FieldCategory, Discrepancy["severity"]> = {
  identity: "high", licence: "high", financial: "high", company: "high",
  address: "medium", date: "medium", contact: "low", obligation: "low", other: "low",
};

const NON_COMPARABLE = new Set(["Obligation", "Date mentioned"]);

/** Group facts by canonical field, keeping the first value each document states. */
function byFieldAndDoc(facts: ExtractedFact[]) {
  const map = new Map<string, Map<string, ExtractedFact>>();
  for (const f of facts) {
    if (NON_COMPARABLE.has(f.field)) continue;
    const perDoc = map.get(f.field) ?? new Map<string, ExtractedFact>();
    if (!perDoc.has(f.evidence.documentId)) perDoc.set(f.evidence.documentId, f);
    map.set(f.field, perDoc);
  }
  return map;
}

export function compareDocuments(docs: DocumentSummary[], facts: ExtractedFact[]) {
  const grouped = byFieldAndDoc(facts);
  const comparison: ComparisonRow[] = [];
  const discrepancies: Discrepancy[] = [];
  const missing: MissingItem[] = [];

  for (const [field, perDoc] of grouped) {
    const present = [...perDoc.values()];
    const category = present[0]!.category;
    const values: ComparisonRow["values"] = {};
    for (const d of docs) {
      const f = perDoc.get(d.id);
      values[d.id] = f ? { value: f.value, factId: f.id } : null;
    }

    let status: ComparisonRow["status"] = "single_source";
    if (present.length > 1) {
      const distinct = [...new Set(present.map((f) => f.normalized))];
      if (distinct.length === 1) status = "match";
      else {
        const minSim = Math.min(...distinct.flatMap((a) => distinct.map((b) => similarity(a, b))));
        const numeric = distinct.every((v) => /^\d+$/.test(v) || /^\d{4}-\d{2}-\d{2}$/.test(v));
        // Spelling/formatting noise is minor; any difference in the digits (plot no., licence no.) is material.
        const digits = new Set(distinct.map((v) => (v.match(/\d+/g) ?? []).join("-")));
        status = !numeric && digits.size === 1 && minSim >= 0.85 ? "minor_variation" : "mismatch";
        discrepancies.push({
          id: randomUUID(), kind: "interpretation", field, category,
          severity: status === "minor_variation" ? "low" : SEVERITY[category],
          explanation: explain(field, present, status),
          facts: present,
        });
      }
    }
    comparison.push({ field, category, status, values });

    if (present.length < docs.length && present.length > 0 && category !== "other") {
      missing.push({
        field, category, scope: "some_documents",
        presentIn: present.map((f) => f.evidence.documentName),
        missingIn: docs.filter((d) => !perDoc.has(d.id)).map((d) => d.name),
      });
    }
  }

  for (const field of EXPECTED_FIELDS) {
    if (!grouped.has(field)) {
      missing.push({ field, category: canonicalField(field).category, scope: "all_documents", presentIn: [], missingIn: docs.map((d) => d.name) });
    }
  }

  const order = { mismatch: 0, minor_variation: 1, match: 2, single_source: 3 };
  comparison.sort((a, b) => order[a.status] - order[b.status] || a.field.localeCompare(b.field));
  const sev = { high: 0, medium: 1, low: 2 };
  discrepancies.sort((a, b) => sev[a.severity] - sev[b.severity]);
  missing.sort((a, b) => (a.scope === b.scope ? 0 : a.scope === "all_documents" ? -1 : 1));
  return { comparison, discrepancies, missing };
}

function explain(field: string, facts: ExtractedFact[], status: ComparisonRow["status"]): string {
  const parts = facts.map((f) => `"${f.value}" in ${f.evidence.documentName}`).join(" vs ");
  return status === "minor_variation"
    ? `${field} differs slightly (possible typo or formatting): ${parts}.`
    : `${field} does not match across documents: ${parts}.`;
}
