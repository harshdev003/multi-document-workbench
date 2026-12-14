import { useEffect, useState } from "react";
import { analyse, deleteDocument, listDocuments, loadSamples, uploadDocuments } from "./api";
import { DocumentList } from "./components/DocumentList";
import { Results } from "./components/Results";
import { Uploader } from "./components/Uploader";
import type { AnalysisResult, ApiResponse, DocumentSummary } from "./types";

const EXAMPLES = [
  "Identify inconsistencies between the application form and supporting documents",
  "Compare the information across all uploaded documents",
  "Extract key dates, obligations, financial values, and missing information",
  "Highlight discrepancies in names, addresses, licence details, or revenue figures",
  "Compare the financial position represented in the documents",
];

export default function App() {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [instruction, setInstruction] = useState(EXAMPLES[0]!);
  const [busy, setBusy] = useState<null | "upload" | "analyse">(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  useEffect(() => { void listDocuments().then((r) => r.ok && setDocs(r.data)); }, []);

  async function addDocs(p: Promise<ApiResponse<DocumentSummary[]>>) {
    setBusy("upload"); setError(null);
    const res = await p;
    setBusy(null);
    if (!res.ok) return setError(res.error.message);
    setDocs((d) => [...res.data, ...d]);
    setSelected((s) => new Set([...s, ...res.data.filter((d) => d.status === "ready").map((d) => d.id)]));
    const failed = res.data.filter((d) => d.status === "failed");
    if (failed.length) setError(`${failed.length} file(s) could not be used: ${failed.map((f) => `${f.name} (${f.error})`).join("; ")}`);
  }

  async function remove(id: string) {
    const res = await deleteDocument(id);
    if (!res.ok) return setError(res.error.message);
    setDocs((d) => d.filter((x) => x.id !== id));
    setSelected((s) => { const n = new Set(s); n.delete(id); return n; });
  }

  async function run() {
    setBusy("analyse"); setError(null);
    const res = await analyse([...selected], instruction);
    setBusy(null);
    if (!res.ok) return setError(res.error.message);
    setResult(res.data);
  }

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="app">
      <header>
        <h1>Multi-Document Intelligence Workbench</h1>
        <span>Upload documents, describe the analysis, get cited findings. Synthetic data only.</span>
      </header>

      <div className="layout">
        <aside>
          <h3>1. Documents</h3>
          <Uploader busy={busy !== null} onFiles={(f) => void addDocs(uploadDocuments(f))} onSamples={() => void addDocs(loadSamples())} />
          <DocumentList docs={docs} selected={selected} onToggle={toggle} onDelete={(id) => void remove(id)} />

          <h3>2. Instruction</h3>
          <textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={1000} rows={3} aria-label="Analysis instruction" />
          <div className="chips">
            {EXAMPLES.map((e) => <button key={e} className={e === instruction ? "on" : ""} onClick={() => setInstruction(e)}>{e}</button>)}
          </div>
          <button className="primary" disabled={busy !== null || selected.size === 0 || instruction.trim().length < 3} onClick={() => void run()}>
            {busy === "analyse" ? "Analysing…" : `Analyse ${selected.size} document${selected.size === 1 ? "" : "s"}`}
          </button>
          {busy === "upload" && <p className="muted">Uploading and extracting text…</p>}
          {error && <div className="error">{error}</div>}
        </aside>

        <main>
          {result ? <Results r={result} /> : (
            <div className="placeholder">
              <p>Results appear here.</p>
              <p className="muted">Tip: click <strong>Load synthetic samples</strong>, then <strong>Analyse</strong>.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
