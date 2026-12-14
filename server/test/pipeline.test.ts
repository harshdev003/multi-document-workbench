import request from "supertest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { FactExtractor } from "../src/analysis/factExtractor.js";
import { MockExtractor } from "../src/analysis/mockExtractor.js";
import type { AnalysisResult, DocumentSummary } from "../src/contracts.js";
import { openDatabase } from "../src/db/database.js";

const samplesDir = fileURLToPath(new URL("../../samples", import.meta.url));
const make = (extractor: FactExtractor = new MockExtractor()) =>
  createApp({ db: openDatabase(":memory:"), extractor, clientOrigin: "*", maxFileBytes: 1024 * 1024, maxFiles: 10, samplesDir });

describe("document pipeline (synthetic samples)", () => {
  let app: ReturnType<typeof make>;
  let docs: DocumentSummary[];
  let result: AnalysisResult;

  beforeAll(async () => {
    app = make();
    docs = (await request(app).post("/api/documents/samples")).body.data;
    const res = await request(app).post("/api/analyses")
      .send({ documentIds: docs.map((d) => d.id), instruction: "Identify inconsistencies between the application form and supporting documents" });
    result = res.body.data;
  });

  it("ingests PDF, text, markdown and CSV documents", () => {
    expect(docs).toHaveLength(5);
    expect(docs.every((d) => d.status === "ready")).toBe(true);
    expect(new Set(docs.map((d) => d.type))).toEqual(new Set(["pdf", "text", "csv"]));
  });

  it("finds the planted licence, address and revenue discrepancies", () => {
    const fields = result.discrepancies.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["Licence number", "Address", "Revenue"]));
    const sev = (f: string) => result.discrepancies.find((d) => d.field === f)?.severity;
    expect(sev("Licence number")).toBe("high"); // 04417 vs 04471: transposed digits are not a "typo"
    expect(sev("Address")).toBe("medium"); // Plot 14 vs Plot 41
    expect(sev("Revenue")).toBe("high");
  });

  it("treats equal values in different formats as a match", () => {
    const expiry = result.comparison.find((c) => c.field === "Licence expiry date");
    expect(expiry?.status).toBe("match"); // "31 March 2027" vs "31/03/2027"
    expect(result.comparison.find((c) => c.field === "PAN")?.status).toBe("match");
  });

  it("flags name spelling differences as minor variations, not hard mismatches", () => {
    const company = result.discrepancies.find((d) => d.field === "Company name");
    expect(company?.severity).toBe("low");
  });

  it("keeps provenance: every fact cites its document and a verbatim quote from it", () => {
    const revenue = result.discrepancies.find((d) => d.field === "Revenue")!;
    const sources = revenue.facts.map((f) => f.evidence.documentName).sort();
    expect(sources).toEqual(["01_application_form.txt", "03_financial_statement_FY2025.csv"]);
    for (const f of result.facts) {
      expect(docs.map((d) => d.id)).toContain(f.evidence.documentId);
      expect(f.evidence.quote.length).toBeGreaterThan(0);
      expect(f.kind).toBe("extracted_fact");
    }
    expect(result.summary.kind).toBe("interpretation");
  });

  it("narrows results to the instruction's focus", async () => {
    const res = await request(app).post("/api/analyses")
      .send({ documentIds: docs.map((d) => d.id), instruction: "Extract key dates and obligations" });
    const cats = new Set((res.body.data as AnalysisResult).facts.map((f) => f.category));
    expect([...cats].every((c) => c === "date" || c === "obligation")).toBe(true);
    expect((res.body.data as AnalysisResult).facts.some((f) => f.category === "obligation")).toBe(true);
  });
});

describe("file validation and error handling", () => {
  it("rejects a fake PDF and a binary .txt without failing the batch", async () => {
    const res = await request(make()).post("/api/documents")
      .attach("files", readFileSync(`${samplesDir}/invalid/fake.pdf`), "fake.pdf")
      .attach("files", readFileSync(`${samplesDir}/invalid/binary.txt`), "binary.txt")
      .attach("files", Buffer.from("Company Name: Test Co"), "ok.txt")
      .attach("files", Buffer.from("MZ..."), "../../evil.exe");
    expect(res.status).toBe(201);
    const byName = Object.fromEntries((res.body.data as DocumentSummary[]).map((d) => [d.name, d]));
    expect(byName["fake.pdf"]?.status).toBe("failed");
    expect(byName["binary.txt"]?.error).toMatch(/binary/);
    expect(byName["ok.txt"]?.status).toBe("ready");
    expect(Object.values(byName).find((d) => d.name.includes("evil"))?.error).toMatch(/Unsupported/);
  });

  it("rejects files over the size limit with 413", async () => {
    const res = await request(make()).post("/api/documents").attach("files", Buffer.alloc(2 * 1024 * 1024, 97), "big.txt");
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("FILE_TOO_LARGE");
  });

  it("validates the analysis request", async () => {
    const res = await request(make()).post("/api/analyses").send({ documentIds: ["not-a-uuid"], instruction: "x" });
    expect(res.status).toBe(400);
  });

  it("falls back to the offline extractor if the LLM fails", async () => {
    const app = make({ name: "anthropic", extract: async () => { throw new Error("timeout"); } });
    const docs = (await request(app).post("/api/documents/samples")).body.data as DocumentSummary[];
    const res = await request(app).post("/api/analyses").send({ documentIds: docs.map((d) => d.id), instruction: "Compare all documents" });
    expect(res.body.data.extractor).toBe("mock-fallback");
  });
});

describe("field matching", () => {
  it("does not confuse a letter's own issue date with the licence issue date", async () => {
    const { canonicalField } = await import("../src/analysis/fields.js");
    expect(canonicalField("Date of Issue").field).not.toBe("Licence issue date");
    expect(canonicalField("Licence Issue Date").field).toBe("Licence issue date");
  });
});
