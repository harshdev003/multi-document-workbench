import type { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// Loaded via require so Vite/Vitest resolve the node: built-in correctly.
const { DatabaseSync: Sqlite } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS documents (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  sha256      TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('ready','failed')),
  error       TEXT,
  chars       INTEGER NOT NULL DEFAULT 0,
  pages       INTEGER,
  truncated   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chunks (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  page        INTEGER,
  start_line  INTEGER NOT NULL,
  text        TEXT NOT NULL,
  PRIMARY KEY (document_id, chunk_index)
);
CREATE TABLE IF NOT EXISTS analyses (
  id          TEXT PRIMARY KEY,
  instruction TEXT NOT NULL,
  document_ids TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
`;

export function openDatabase(file: string): DatabaseSync {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new Sqlite(file);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA_SQL);
  return db;
}
