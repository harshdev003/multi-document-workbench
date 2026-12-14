import { useState } from "react";
import type { AnalysisResult, ExtractedFact } from "../types";
import { toMarkdown } from "../exporters";

type Tab = "discrepancies" | "comparison" | "missing" | "facts" | "documents";

function Source({ f }: { f: ExtractedFact }) {
  const e = f.evidence;
  const where = [e.page ? `p.${e.page}` : null, e.line ? `line ${e.line}` : null].filter(Boolean).join(", ");
  return (
    <span className="source" title={`"${e.quote}"`}>
      📄 {e.documentName}{where && <em> ({where})</em>}
    </span>
  );
}

const Badge = ({ kind }: { kind: "fact" | "ai" }) =>
  kind === "fact" ? <span className="badge fact">Extracted fact</span> : <span className="badge ai">AI interpretation</span>;

export function Results({ r }: { r: AnalysisResult }) {
  const [tab, setTab] = useState<Tab>(r.discrepancies.length ? "discrepancies" : "comparison");
  const [copied, setCopied] = useState<string | null>(null);
  const docs = r.documents.filter((d) => d.status === "ready");
  const factById = new Map(r.facts.map((f) => [f.id, f]));

  async function copy(kind: "md" | "json") {
    try {
      await navigator.clipboard.writeText(kind === "md" ? toMarkdown(r) : JSON.stringify(r, null, 2));
      setCopied(kind === "md" ? "Report copied as Markdown" : "Copied as JSON");
    } catch { setCopied("Clipboard blocked by browser"); }
    setTimeout(() => setCopied(null), 1800);
  }

  const tabs: [Tab, string, number][] = [
    ["discrepancies", "Discrepancies", r.discrepancies.length],
    ["comparison", "Comparison", r.comparison.length],
    ["missing", "Missing info", r.missing.length],
    ["facts", "Key values", r.facts.length],
    ["documents", "Per document", r.perDocument.length],
  ];

  return (
    <section className="results">
      <div className="summary">
        <div className="summary-head"><h2>Summary</h2><Badge kind="ai" /></div>
        <p>{r.summary.text}</p>
        <small className="muted">
          Based on: {r.summary.basedOnDocuments.join(", ")} · extractor: {r.extractor}
          {r.focus.length > 0 && <> · focus: {r.focus.join(", ")}</>}
        </small>
        {r.warnings.map((w) => <div key={w} className="warning">⚠ {w}</div>)}
        <div className="row actions">
          <button onClick={() => copy("md")}>Copy report (Markdown)</button>
          <button className="secondary" onClick={() => copy("json")}>Copy JSON</button>
          {copied && <span className="ok">{copied}</span>}
        </div>
      </div>

      <nav className="tabs">
        {tabs.map(([t, label, n]) => (
          <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{label} <span className="count">{n}</span></button>
        ))}
      </nav>

      {tab === "discrepancies" && (
        r.discrepancies.length === 0 ? <p className="muted">No discrepancies found for this instruction.</p> :
        <div className="cards">
          {r.discrepancies.map((d) => (
            <div key={d.id} className={`card sev-${d.severity}`}>
              <div className="card-head"><strong>{d.field}</strong><span className={`sev ${d.severity}`}>{d.severity}</span><Badge kind="ai" /></div>
              <p>{d.explanation}</p>
              <table className="evidence">
                <tbody>
                  {d.facts.map((f) => (
                    <tr key={f.id}><td className="val">{f.value}</td><td><Source f={f} /></td><td className="quote">“{f.evidence.quote}”</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {tab === "comparison" && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Field</th><th>Status</th>{docs.map((d) => <th key={d.id} title={d.name}>{d.name}</th>)}</tr></thead>
            <tbody>
              {r.comparison.map((c) => (
                <tr key={c.field}>
                  <td><strong>{c.field}</strong></td>
                  <td><span className={`status ${c.status}`}>{c.status.replace("_", " ")}</span></td>
                  {docs.map((d) => {
                    const v = c.values[d.id];
                    const f = v ? factById.get(v.factId) : undefined;
                    return <td key={d.id} title={f ? `“${f.evidence.quote}”` : "Not stated in this document"}>{v?.value ?? <span className="muted">-</span>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <small className="muted">Hover a value to see the exact source quote.</small>
        </div>
      )}

      {tab === "missing" && (
        <ul className="missing">
          {r.missing.map((m) => (
            <li key={`${m.field}-${m.scope}`}>
              <strong>{m.field}</strong>{" "}
              {m.scope === "all_documents"
                ? <span className="sev high">not found in any document</span>
                : <>missing in <em>{m.missingIn.join(", ")}</em> · stated in {m.presentIn.join(", ")}</>}
            </li>
          ))}
        </ul>
      )}

      {tab === "facts" && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Field</th><th>Value</th><th>Source</th><th>Quote</th></tr></thead>
            <tbody>
              {r.facts.map((f) => (
                <tr key={f.id}><td>{f.field}</td><td>{f.value}</td><td><Source f={f} /></td><td className="quote">“{f.evidence.quote}”</td></tr>
              ))}
            </tbody>
          </table>
          <Badge kind="fact" /> <small className="muted">Every row is stated verbatim in the cited document.</small>
        </div>
      )}

      {tab === "documents" && (
        <div className="cards">
          {r.perDocument.map((p) => (
            <div key={p.documentId} className="card">
              <div className="card-head"><strong>📄 {p.documentName}</strong></div>
              <p>{p.summary}</p>
              <small className="muted">Categories: {p.categories.join(", ") || "none"}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
