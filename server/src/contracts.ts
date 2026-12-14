/** API contract. Copied to client/src/types.ts - keep in sync. */
export type DocumentType = "pdf" | "text" | "csv";
export type DocumentStatus = "ready" | "failed";

export interface DocumentSummary {
  id: string;
  name: string;
  type: DocumentType | "unknown";
  sizeBytes: number;
  status: DocumentStatus;
  error?: string;
  chars: number;
  chunks: number;
  pages?: number;
  truncated: boolean;
}

export type FieldCategory = "identity" | "company" | "address" | "licence" | "financial" | "date" | "contact" | "obligation" | "other";

/** Where a fact came from: always a specific document, location and verbatim quote. */
export interface Evidence {
  documentId: string;
  documentName: string;
  chunkIndex: number;
  page?: number;
  line?: number;
  quote: string;
}

/** Something literally stated in a document. */
export interface ExtractedFact {
  id: string;
  kind: "extracted_fact";
  field: string;
  category: FieldCategory;
  value: string;
  normalized: string;
  evidence: Evidence;
}

export interface ComparisonRow {
  field: string;
  category: FieldCategory;
  status: "match" | "mismatch" | "minor_variation" | "single_source";
  values: Record<string, { value: string; factId: string } | null>;
}

/** Produced by reasoning over facts: always cites the facts it is based on. */
export interface Discrepancy {
  id: string;
  kind: "interpretation";
  field: string;
  category: FieldCategory;
  severity: "high" | "medium" | "low";
  explanation: string;
  facts: ExtractedFact[];
}

export interface MissingItem {
  field: string;
  category: FieldCategory;
  presentIn: string[];
  missingIn: string[];
  scope: "some_documents" | "all_documents";
}

export interface DocumentInsight {
  documentId: string;
  documentName: string;
  factCount: number;
  categories: FieldCategory[];
  summary: string;
}

export interface AnalysisResult {
  id: string;
  instruction: string;
  focus: FieldCategory[];
  createdAt: string;
  extractor: "mock" | "anthropic" | "mock-fallback";
  documents: DocumentSummary[];
  perDocument: DocumentInsight[];
  facts: ExtractedFact[];
  comparison: ComparisonRow[];
  discrepancies: Discrepancy[];
  missing: MissingItem[];
  summary: { kind: "interpretation"; text: string; basedOnDocuments: string[] };
  warnings: string[];
}

export type ErrorCode = "VALIDATION_ERROR" | "UNSUPPORTED_FILE" | "FILE_TOO_LARGE" | "NOT_FOUND" | "ANALYSIS_FAILED" | "INTERNAL_ERROR";

export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } };
