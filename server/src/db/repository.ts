import type { DatabaseSync } from "node:sqlite";
import type { AnalysisResult, DocumentSummary, DocumentType } from "../contracts.js";
import type { Chunk } from "../ingest/chunker.js";

interface DocRow {
  id: string; name: string; type: string; size_bytes: number; status: "ready" | "failed";
  error: string | null; chars: number; pages: number | null; truncated: number; chunk_count: number;
}

export interface StoredDocument { summary: DocumentSummary; chunks: Chunk[] }

/** All SQL lives here and is parameterised. */
export class Repository {
  constructor(private readonly db: DatabaseSync) {}

  saveDocument(doc: DocumentSummary & { sha256: string }, chunks: Chunk[]): void {
    this.db.exec("BEGIN");
    try {
      this.db.prepare(`INSERT INTO documents (id, name, type, size_bytes, sha256, status, error, chars, pages, truncated, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        doc.id, doc.name, doc.type, doc.sizeBytes, doc.sha256, doc.status, doc.error ?? null,
        doc.chars, doc.pages ?? null, doc.truncated ? 1 : 0, new Date().toISOString());
      const ins = this.db.prepare("INSERT INTO chunks (document_id, chunk_index, page, start_line, text) VALUES (?, ?, ?, ?, ?)");
      for (const c of chunks) ins.run(doc.id, c.index, c.page ?? null, c.startLine, c.text);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  getDocuments(ids: string[]): StoredDocument[] {
    if (!ids.length) return [];
    const rows = this.db.prepare(`SELECT d.*, (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) AS chunk_count
      FROM documents d WHERE d.id IN (${ids.map(() => "?").join(",")})`).all(...ids) as unknown as DocRow[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const chunkStmt = this.db.prepare("SELECT chunk_index, page, start_line, text FROM chunks WHERE document_id = ? ORDER BY chunk_index");
    return ids.flatMap((id) => {
      const r = byId.get(id);
      if (!r) return [];
      const chunks = (chunkStmt.all(id) as unknown as { chunk_index: number; page: number | null; start_line: number; text: string }[])
        .map((c) => ({ index: c.chunk_index, page: c.page ?? undefined, startLine: c.start_line, text: c.text }));
      return [{ summary: toSummary(r), chunks }];
    });
  }

  listDocuments(): DocumentSummary[] {
    const rows = this.db.prepare(`SELECT d.*, (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) AS chunk_count
      FROM documents d ORDER BY created_at DESC LIMIT 100`).all() as unknown as DocRow[];
    return rows.map(toSummary);
  }

  deleteDocument(id: string): boolean {
    return Number(this.db.prepare("DELETE FROM documents WHERE id = ?").run(id).changes) > 0;
  }

  saveAnalysis(result: AnalysisResult, documentIds: string[]): void {
    this.db.prepare("INSERT INTO analyses (id, instruction, document_ids, result_json, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(result.id, result.instruction, JSON.stringify(documentIds), JSON.stringify(result), result.createdAt);
  }
}

function toSummary(r: DocRow): DocumentSummary {
  return {
    id: r.id, name: r.name, type: r.type as DocumentType, sizeBytes: r.size_bytes, status: r.status,
    error: r.error ?? undefined, chars: r.chars, chunks: r.chunk_count, pages: r.pages ?? undefined, truncated: r.truncated === 1,
  };
}
