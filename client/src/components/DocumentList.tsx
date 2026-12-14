import type { DocumentSummary } from "../types";

const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

export function DocumentList(props: {
  docs: DocumentSummary[]; selected: Set<string>;
  onToggle: (id: string) => void; onDelete: (id: string) => void;
}) {
  if (!props.docs.length) return <p className="muted">No documents yet.</p>;
  return (
    <ul className="docs">
      {props.docs.map((d) => (
        <li key={d.id} className={d.status}>
          <label>
            <input type="checkbox" disabled={d.status !== "ready"} checked={props.selected.has(d.id)} onChange={() => props.onToggle(d.id)} />
            <span className={`type ${d.type}`}>{d.type.toUpperCase()}</span>
            <span className="name" title={d.name}>{d.name}</span>
          </label>
          <span className="meta">
            {d.status === "ready"
              ? `${kb(d.sizeBytes)} · ${d.pages ? `${d.pages} page${d.pages > 1 ? "s" : ""} · ` : ""}${d.chunks} chunk${d.chunks > 1 ? "s" : ""}${d.truncated ? " · truncated" : ""}`
              : <span className="err">{d.error}</span>}
          </span>
          <button className="icon" aria-label={`Remove ${d.name}`} onClick={() => props.onDelete(d.id)}>×</button>
        </li>
      ))}
    </ul>
  );
}
