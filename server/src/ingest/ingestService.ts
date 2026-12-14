import { createHash, randomUUID } from "node:crypto";
import type { DocumentSummary } from "../contracts.js";
import type { Repository } from "../db/repository.js";
import { chunkPages } from "./chunker.js";
import { extractPages } from "./extractors.js";
import { validateFile } from "./fileValidation.js";

export interface IncomingFile { originalName: string; bytes: Buffer }

/** Validate → extract → chunk → persist. One bad file never fails the whole batch. */
export class IngestService {
  constructor(private readonly repo: Repository) {}

  async ingest(files: IncomingFile[]): Promise<DocumentSummary[]> {
    const out: DocumentSummary[] = [];
    for (const f of files) out.push(await this.ingestOne(f));
    return out;
  }

  private async ingestOne(file: IncomingFile): Promise<DocumentSummary> {
    const id = randomUUID();
    const sha256 = createHash("sha256").update(file.bytes).digest("hex");
    const v = validateFile(file.originalName, file.bytes);
    const base = { id, sizeBytes: file.bytes.length, chars: 0, chunks: 0, truncated: false };

    if (!v.ok) {
      const doc: DocumentSummary = { ...base, name: file.originalName.slice(0, 120), type: "unknown", status: "failed", error: v.reason };
      this.repo.saveDocument({ ...doc, sha256 }, []);
      return doc;
    }
    try {
      const pages = await extractPages(v.type, file.bytes);
      const { chunks, chars, truncated } = chunkPages(pages);
      if (!chunks.length) throw new Error("No readable text found in document");
      const doc: DocumentSummary = {
        ...base, name: v.safeName, type: v.type, status: "ready", chars, chunks: chunks.length, truncated,
        pages: v.type === "pdf" ? pages.length : undefined,
      };
      this.repo.saveDocument({ ...doc, sha256 }, chunks);
      return doc;
    } catch (err) {
      const reason = err instanceof Error && /no (extractable|readable) text/i.test(err.message)
        ? err.message : "Document could not be read (it may be corrupt or password-protected)";
      console.warn(`[ingest] ${v.safeName}:`, (err as Error).message);
      const doc: DocumentSummary = { ...base, name: v.safeName, type: v.type, status: "failed", error: reason };
      this.repo.saveDocument({ ...doc, sha256 }, []);
      return doc;
    }
  }
}
