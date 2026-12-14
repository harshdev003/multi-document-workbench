import { fileURLToPath } from "node:url";
import { AnthropicExtractor } from "./analysis/anthropicExtractor.js";
import type { FactExtractor } from "./analysis/factExtractor.js";
import { MockExtractor } from "./analysis/mockExtractor.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";

const cfg = loadConfig();
const extractor: FactExtractor = cfg.AI_PROVIDER === "anthropic"
  ? new AnthropicExtractor(cfg.ANTHROPIC_API_KEY!, cfg.ANTHROPIC_MODEL)
  : new MockExtractor();

createApp({
  db: openDatabase(cfg.DATABASE_FILE),
  extractor,
  clientOrigin: cfg.CLIENT_ORIGIN,
  maxFileBytes: cfg.MAX_FILE_MB * 1024 * 1024,
  maxFiles: cfg.MAX_FILES,
  samplesDir: fileURLToPath(new URL("../../samples", import.meta.url)),
}).listen(cfg.API_PORT, () => console.log(`API listening on http://localhost:${cfg.API_PORT} (extractor: ${extractor.name})`));
