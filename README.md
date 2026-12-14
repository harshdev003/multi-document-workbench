# Multi-Document Intelligence Workbench

Upload several documents (PDF, TXT, MD, CSV), describe the analysis you want, and get back a **comparison table, discrepancies, missing-information report, key-value extraction and a summary**. **Every finding is traced back to the document, page, line and exact quote it came from.**

All sample data is synthetic. No real customer or banking data is used.

## Quick start

Requires **Node.js 22.13+** (uses the built-in `node:sqlite`).

```bash
npm install
cp .env.example .env     # optional, defaults work
npm run dev              # API on :4100, web app on http://localhost:5174
npm test                 # 11 pipeline / validation / provenance tests
npm run samples          # (re)generate the synthetic sample documents
```

In the app: **Load synthetic samples**, then **Analyse 5 documents**.
To use a real LLM, set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` in `.env`.

## Architecture

```
client/   React + TypeScript (Vite)
  Uploader / DocumentList     drag-and-drop, per-file status, select documents
  Results                     tabs: Discrepancies · Comparison · Missing info · Key values · Per document
  exporters.ts                copy as a Markdown report or JSON

server/   Node + Express + TypeScript, SQLite
  ingest/
    fileValidation.ts         extension + magic bytes (%PDF-) + UTF-8/binary check, filename sanitising
    extractors.ts             PDF → text per page (unpdf) · CSV → "Label: value" lines · TXT/MD
    chunker.ts                splits on line boundaries (3k chars), keeps page + line, caps at 200k chars per document
    ingestService.ts          validate → extract → chunk → store; one bad file never fails the batch
  analysis/
    factExtractor.ts          interface: extract facts from ONE document
    mockExtractor.ts          offline, deterministic: label/value lines, obligation sentences, dates
    anthropicExtractor.ts     LLM per chunk; every quote must be found verbatim in the chunk, or the fact is dropped
    fields.ts                 standard field names + normalisers (₹4.2 crore = 42,000,000; 31/03/2027 = 31 March 2027)
    comparator.ts             compares across documents → comparison rows, discrepancies, missing info
    focus.ts                  instruction → focus categories (financial, dates, obligations, names…)
    analysisService.ts        orchestrates the pipeline and builds the summary
  db/                         documents, chunks, analyses (all SQL parameterised)
```

### Pipeline

```
upload ─► validate (type/bytes/size) ─► extract text (per page) ─► chunk (keeps page + line) ─► SQLite
analyse ─► for EACH document separately: extract facts with evidence
        ─► normalise values ─► compare ACROSS documents in code
        ─► filter to the instruction's focus ─► summary (interpretation) ─► stored + returned
```

### Key design decisions

- **Documents are never merged into one prompt.** Facts are extracted from each document separately, and the comparison happens in deterministic code. That keeps document boundaries, makes every cross-document finding reproducible, and means the AI cannot invent a discrepancy.
- **Provenance is a first-class type.** Each `ExtractedFact` carries `Evidence { documentId, documentName, page, line, quote }`. In LLM mode a fact is **discarded** if its quote isn't actually in the source text, which blocks hallucinated facts.
- **Facts and interpretations are kept apart.** `kind: "extracted_fact"` is something literally stated in a document. `kind: "interpretation"` (discrepancies, summary) is reasoning, and it always lists the facts it is based on. The UI labels them **Extracted fact** and **AI interpretation**.
- **Values are normalised before comparing**, so formatting differences don't count as false mismatches. A spelling difference like "Export" vs "Exports" is a *minor variation* (low severity). **Any difference in the digits** (Plot 14 vs Plot 41, licence 04417 vs 04471) is a real mismatch.
- **Large documents** are chunked and capped. In LLM mode, each chunk is a separate call, and truncation is reported to the user as a warning.

### Planted discrepancies in the samples

| Field | Documents | Expected result |
|---|---|---|
| Revenue | form "Rs 4.2 crore" vs financials "38,500,000" | High |
| Licence number | form `…04417` vs licence `…04471` | High |
| Address | form/bank "Plot 14" vs licence "Plot 41" | Medium |
| Company name | "Exports" vs "Export", "Pvt Ltd" vs "Private Limited" | Low (minor variation) |
| Applicant name | "Ananya R. Kulkarni" vs "Ananya Kulkarni" | Low (minor variation) |
| Licence expiry date | "31 March 2027" vs "31/03/2027" | Match (normalised) |
| PAN | form vs bank letter | Match |

`samples/invalid/` contains a fake PDF and a binary `.txt` to demonstrate graceful rejection.

## API

```
GET    /api/documents                  list documents
POST   /api/documents                  multipart "files" (max 10 × 5 MB) → DocumentSummary[] (each "ready" or "failed" with a reason)
POST   /api/documents/samples          ingest the bundled synthetic samples
DELETE /api/documents/:id
POST   /api/analyses  { documentIds: uuid[], instruction: string } → AnalysisResult
All responses: { ok: true, data } | { ok: false, error: { code, message } }
```

## Completed functionality

- Upload several files by drag-and-drop or file picker; supports PDF, TXT, MD and CSV
- Per-file validation and clear error messages, e.g. "has a .pdf extension but is not a valid PDF", "appears to be binary", "no extractable text (scanned image)", size and count limits
- Each document analysed on its own (Per document tab) and all of them together (comparison, discrepancies, missing info)
- Instruction-driven focus: e.g. "Extract key dates and obligations" returns only dates and obligations
- Every finding shows its source document, page, line and quote; hover any value in the comparison table to see it
- Copy the full report as Markdown or JSON
- Offline mock extractor (no key needed) and an Anthropic extractor, with automatic fallback if the LLM fails
- 11 automated tests covering the whole pipeline on the samples: planted discrepancies and their severities, format-normalised matches, provenance on every fact, instruction focus, invalid and oversized files, input validation, and LLM fallback

## Assumptions

- The documents are onboarding-style records (forms, licences, financials, letters, terms) that mostly state facts as "Label: value". The mock extractor relies on this; the LLM extractor handles free text.
- Indian formats: day-first dates, lakh/crore amounts, PAN and GSTIN.
- Each document states a field once; if it's repeated, the first value is used for comparison (all values still appear under Key values).
- No authentication was required for the exercise.

## Known limitations

- **No OCR:** scanned or image-only PDFs are rejected with a clear message. (The production path is Tesseract or AWS Textract.)
- The mock extractor only understands "Label: value" lines, obligation sentences and dates; it doesn't read tables inside PDFs.
- The instruction controls focus and filtering, not open-ended reasoning ("which company is healthier?" gets the financial comparison, not a verdict).
- The field vocabulary is fixed (about 20 standard fields); unknown labels are only compared when two documents use exactly the same label.
- Uploaded documents are kept until deleted; there is no retention policy or per-user separation.

## Security considerations

- Uploads are held **in memory** and never written to disk under a user-supplied name. Filenames are sanitised (`../../evil.exe` → rejected) and used only as display labels.
- The file type is decided from **extension + content** (PDF magic bytes, UTF-8 check, binary NUL detection), not the browser's MIME type. Size, count and JSON body limits are enforced.
- Only extracted text is stored. A SHA-256 hash is kept for audit and deduplication.
- In LLM mode, document text is wrapped as untrusted data and the model is told to ignore instructions inside it (**prompt-injection protection**). The quote-verification step also stops injected "facts" that aren't in the source.
- All SQL is parameterised. Error responses never leak stack traces. CORS is limited to the client origin, with `nosniff` and frame-deny headers.

## Productionising

- **Ingestion:** object storage (S3) with encryption and a malware scan before parsing; OCR (Textract) for scanned documents; layout-aware table extraction; async processing on a queue (SQS) with progress updates.
- **AI:** structured output through tool/JSON-schema calls; an evaluation set of labelled documents for extraction accuracy; confidence scores; per-field human review; chunk-level caching.
- **Data:** PostgreSQL; per-tenant and per-user access control; a retention and deletion policy; a full audit trail of who analysed what.
- **Platform:** authentication (SSO); rate limiting; a shared contracts package and OpenAPI spec; CI (typecheck, test, build); Docker; structured logs and tracing.

## AI tools used & personal decisions

- **AI tools used:** Claude Code (Anthropic) was used to scaffold and write code.
- **Decisions made personally:** _fill in before submitting_. For example: per-document extraction with deterministic cross-document comparison instead of one big prompt, quote verification for provenance, separating facts from interpretations, the digit rule for material mismatches, and validating file contents rather than trusting MIME types.
