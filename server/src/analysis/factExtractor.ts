import type { ExtractedFact } from "../contracts.js";
import type { StoredDocument } from "../db/repository.js";

export interface FactExtractor {
  readonly name: "mock" | "anthropic";
  /** Extract facts from ONE document. Documents are never merged into one prompt. */
  extract(doc: StoredDocument): Promise<ExtractedFact[]>;
}
