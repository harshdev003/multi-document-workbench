import { useRef, useState, type DragEvent } from "react";

const ACCEPT = ".pdf,.txt,.md,.csv";

export function Uploader({ busy, onFiles, onSamples }: { busy: boolean; onFiles: (f: File[]) => void; onSamples: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
  };
  return (
    <div
      className={`dropzone ${over ? "over" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <p><strong>Drop documents here</strong> or</p>
      <div className="row">
        <button disabled={busy} onClick={() => input.current?.click()}>Choose files</button>
        <button disabled={busy} className="secondary" onClick={onSamples}>Load synthetic samples</button>
      </div>
      <small>PDF, TXT, MD, CSV · max 5 MB each · up to 10 at once</small>
      <input
        ref={input} type="file" multiple accept={ACCEPT} hidden
        onChange={(e) => { if (e.target.files?.length) onFiles([...e.target.files]); e.target.value = ""; }}
      />
    </div>
  );
}
