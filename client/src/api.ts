import type { AnalysisResult, ApiResponse, DocumentSummary } from "./types";

async function call<T>(url: string, init?: RequestInit): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(url, init);
    return (await res.json()) as ApiResponse<T>;
  } catch {
    return { ok: false, error: { code: "INTERNAL_ERROR", message: "Can't reach the server. Is the API running?" } };
  }
}

export const listDocuments = () => call<DocumentSummary[]>("/api/documents");
export const loadSamples = () => call<DocumentSummary[]>("/api/documents/samples", { method: "POST" });
export const deleteDocument = (id: string) => call<{ deleted: string }>(`/api/documents/${id}`, { method: "DELETE" });

export function uploadDocuments(files: File[]) {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  return call<DocumentSummary[]>("/api/documents", { method: "POST", body: form });
}

export const analyse = (documentIds: string[], instruction: string) =>
  call<AnalysisResult>("/api/analyses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ documentIds, instruction }),
  });
