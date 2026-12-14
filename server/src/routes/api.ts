import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ApiResponse } from "../contracts.js";
import type { AnalysisService } from "../analysis/analysisService.js";
import type { Repository } from "../db/repository.js";
import { AppError } from "../errors.js";
import type { IngestService } from "../ingest/ingestService.js";

const AnalyseBody = z.object({
  documentIds: z.array(z.string().uuid()).min(1, "Select at least one document").max(25),
  instruction: z.string().trim().min(3, "Instruction is too short").max(1000, "Instruction is too long (max 1000 characters)"),
});

export interface Deps {
  repo: Repository; ingest: IngestService; analysis: AnalysisService;
  maxFileBytes: number; maxFiles: number; samplesDir: string;
}

export function apiRouter(d: Deps): Router {
  const r = Router();
  // Memory storage: uploads never touch disk under a user-controlled name.
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: d.maxFileBytes, files: d.maxFiles } });
  const ok = <T>(res: Response, data: T, status = 200) => res.status(status).json({ ok: true, data } satisfies ApiResponse<T>);

  r.get("/health", (_req, res) => ok(res, { status: "up" }));

  r.get("/documents", (_req, res) => ok(res, d.repo.listDocuments()));

  r.post("/documents", (req, res, next) => {
    upload.array("files")(req, res, async (err: unknown) => {
      try {
        if (err instanceof multer.MulterError) {
          throw err.code === "LIMIT_FILE_SIZE"
            ? new AppError("FILE_TOO_LARGE", `Each file must be under ${Math.round(d.maxFileBytes / 1048576)} MB`, 413)
            : new AppError("VALIDATION_ERROR", err.code === "LIMIT_FILE_COUNT" ? `Upload at most ${d.maxFiles} files at once` : err.message);
        }
        if (err) throw err;
        const files = (req.files as Express.Multer.File[] | undefined) ?? [];
        if (!files.length) throw new AppError("VALIDATION_ERROR", "No files received (use the 'files' field)");
        ok(res, await d.ingest.ingest(files.map((f) => ({ originalName: f.originalname, bytes: f.buffer }))), 201);
      } catch (e) { next(e); }
    });
  });

  r.post("/documents/samples", async (_req, res, next) => {
    try {
      const names = (await readdir(d.samplesDir)).filter((n) => /\.(pdf|txt|csv|md)$/i.test(n)).sort();
      const files = await Promise.all(names.map(async (n) => ({ originalName: n, bytes: await readFile(join(d.samplesDir, n)) })));
      ok(res, await d.ingest.ingest(files), 201);
    } catch (e) { next(e); }
  });

  r.delete("/documents/:id", (req, res, next) => {
    try {
      if (!z.string().uuid().safeParse(req.params.id).success || !d.repo.deleteDocument(req.params.id)) {
        throw new AppError("NOT_FOUND", "Document not found", 404);
      }
      ok(res, { deleted: req.params.id });
    } catch (e) { next(e); }
  });

  r.post("/analyses", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = AnalyseBody.safeParse(req.body);
      if (!body.success) throw new AppError("VALIDATION_ERROR", body.error.issues[0]?.message ?? "Invalid request");
      ok(res, await d.analysis.analyse([...new Set(body.data.documentIds)], body.data.instruction));
    } catch (e) { next(e); }
  });

  return r;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ ok: false, error: { code: err.code, message: err.message } } satisfies ApiResponse<never>);
    return;
  }
  if (err instanceof SyntaxError) {
    res.status(400).json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Malformed JSON body" } } satisfies ApiResponse<never>);
    return;
  }
  console.error("[unhandled]", err);
  res.status(500).json({ ok: false, error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." } } satisfies ApiResponse<never>);
}
