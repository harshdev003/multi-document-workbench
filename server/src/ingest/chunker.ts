import type { PageText } from "./extractors.js";

export interface Chunk { index: number; page?: number; startLine: number; text: string }

export const MAX_CHUNK_CHARS = 3000;
export const MAX_DOCUMENT_CHARS = 200_000;

/**
 * Split on line boundaries so each chunk stays small enough for one LLM call,
 * keeping page + starting line for provenance. Very large documents are capped.
 */
export function chunkPages(pages: PageText[], maxChunk = MAX_CHUNK_CHARS, maxTotal = MAX_DOCUMENT_CHARS):
  { chunks: Chunk[]; chars: number; truncated: boolean } {
  const chunks: Chunk[] = [];
  let total = 0, truncated = false;

  outer: for (const p of pages) {
    const lines = p.text.replace(/\r\n?/g, "\n").split("\n");
    let buf: string[] = [], bufLen = 0, start = 1;
    const flush = () => {
      if (buf.some((l) => l.trim())) chunks.push({ index: chunks.length, page: p.page, startLine: start, text: buf.join("\n") });
      buf = []; bufLen = 0;
    };
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i]!;
      if (total + line.length > maxTotal) { truncated = true; flush(); break outer; }
      if (line.length > maxChunk) line = line.slice(0, maxChunk);
      if (bufLen + line.length > maxChunk && buf.length) { flush(); start = i + 1; }
      if (!buf.length) start = i + 1;
      buf.push(line); bufLen += line.length + 1; total += line.length + 1;
    }
    flush();
  }
  return { chunks, chars: total, truncated };
}
