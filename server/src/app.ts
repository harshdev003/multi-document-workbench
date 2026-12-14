import cors from "cors";
import express, { type Express } from "express";
import type { DatabaseSync } from "node:sqlite";
import { AnalysisService } from "./analysis/analysisService.js";
import type { FactExtractor } from "./analysis/factExtractor.js";
import { Repository } from "./db/repository.js";
import { IngestService } from "./ingest/ingestService.js";
import { apiRouter, errorHandler } from "./routes/api.js";

export interface AppOptions {
  db: DatabaseSync; extractor: FactExtractor; clientOrigin: string;
  maxFileBytes: number; maxFiles: number; samplesDir: string;
}

export function createApp(o: AppOptions): Express {
  const repo = new Repository(o.db);
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: o.clientOrigin }));
  app.use(express.json({ limit: "20kb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  app.use("/api", apiRouter({
    repo, ingest: new IngestService(repo), analysis: new AnalysisService(repo, o.extractor),
    maxFileBytes: o.maxFileBytes, maxFiles: o.maxFiles, samplesDir: o.samplesDir,
  }));
  app.use((_req, res) => res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Route not found" } }));
  app.use(errorHandler);
  return app;
}
