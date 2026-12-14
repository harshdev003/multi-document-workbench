import type { DocumentType } from "../contracts.js";

export type Validation = { ok: true; type: DocumentType; safeName: string } | { ok: false; reason: string };

const EXT_TYPES: Record<string, DocumentType> = { pdf: "pdf", txt: "text", md: "text", csv: "csv" };

/** Strip paths/control chars so the original name is only ever used as a display label. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "document";
  const clean = base.replace(/[^\w.\- ()]/g, "_").replace(/_{2,}/g, "_").slice(0, 120).trim();
  return clean || "document";
}

/**
 * Trust nothing the browser says: decide the type from the extension AND the bytes.
 * A PDF must start with %PDF-; a text/CSV file must be valid UTF-8 without binary NUL bytes.
 */
export function validateFile(originalName: string, bytes: Buffer): Validation {
  const safeName = sanitizeFileName(originalName);
  const ext = safeName.toLowerCase().split(".").pop() ?? "";
  const type = EXT_TYPES[ext];
  if (!type) return { ok: false, reason: `Unsupported file type ".${ext}". Use PDF, TXT, MD or CSV.` };
  if (bytes.length === 0) return { ok: false, reason: "File is empty" };

  if (type === "pdf") {
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, reason: "File has a .pdf extension but is not a valid PDF" };
    return { ok: true, type, safeName };
  }
  if (bytes.includes(0)) return { ok: false, reason: "File appears to be binary, not text" };
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, reason: "Text file is not valid UTF-8" };
  }
  return { ok: true, type, safeName };
}
