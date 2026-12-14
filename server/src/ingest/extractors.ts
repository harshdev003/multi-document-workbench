import { extractText, getDocumentProxy } from "unpdf";
import type { DocumentType } from "../contracts.js";

/** One logical page of text (non-PDF documents are a single page). */
export interface PageText { page?: number; text: string }

export async function extractPages(type: DocumentType, bytes: Buffer): Promise<PageText[]> {
  switch (type) {
    case "pdf": return extractPdf(bytes);
    case "csv": return [{ text: csvToText(bytes.toString("utf8")) }];
    case "text": return [{ text: bytes.toString("utf8").replace(/^﻿/, "") }];
  }
}

async function extractPdf(bytes: Buffer): Promise<PageText[]> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = (Array.isArray(text) ? text : [text]).map((t, i) => ({ page: i + 1, text: t }));
  if (!pages.some((p) => p.text.trim())) {
    throw new Error("PDF contains no extractable text (it may be a scanned image - OCR is not enabled)");
  }
  return pages;
}

/** Minimal RFC-4180 parser (quoted fields, escaped quotes). */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const s = input.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

/**
 * Turn CSV into "Label: value" lines so the same fact extractor handles every format.
 * Two-column CSVs are treated as key/value; wider ones as records keyed by the first column.
 */
export function csvToText(input: string): string {
  const rows = parseCsv(input);
  const [header, ...body] = rows;
  if (!header) return "";
  if (header.length === 2) {
    const isHeader = /^(field|key|item|attribute|name)$/i.test(header[0]!) && /^(value|amount|detail)/i.test(header[1]!);
    return (isHeader ? body : rows).map(([k, v]) => `${k}: ${v ?? ""}`).join("\n");
  }
  if (body.length === 1) return header.map((h, i) => `${h}: ${body[0]![i] ?? ""}`).join("\n");
  return body.map((r) => header.slice(1).map((h, i) => `${r[0]} ${h}: ${r[i + 1] ?? ""}`).join("\n")).join("\n");
}
