import type { FieldCategory } from "../contracts.js";

interface FieldDef { field: string; category: FieldCategory; aliases: RegExp; compare: boolean }

/** Canonical field vocabulary: different documents label the same thing differently. */
export const FIELDS: FieldDef[] = [
  { field: "Applicant name", category: "identity", compare: true, aliases: /^(applicant|full|customer|account holder|director|proprietor|authori[sz]ed signatory)( name)?$|^name$/i },
  { field: "Company name", category: "company", compare: true, aliases: /^(company|business|legal|entity|registered|firm|trade)( name)?$|^name of (the )?(company|business|entity)$/i },
  { field: "Date of birth", category: "date", compare: true, aliases: /^(date of birth|dob|birth date)$/i },
  { field: "PAN", category: "identity", compare: true, aliases: /^(pan|pan number|pan no\.?|permanent account number)$/i },
  { field: "GSTIN", category: "licence", compare: true, aliases: /^(gstin|gst number|gst no\.?|gst registration)$/i },
  { field: "Address", category: "address", compare: true, aliases: /^((registered|business|residential|office|correspondence|premises) )?address$/i },
  { field: "Licence number", category: "licence", compare: true, aliases: /^(trade )?licen[cs]e( number| no\.?)?$/i },
  { field: "Licence issue date", category: "date", compare: true, aliases: /^licen[cs]e (issue|issued) (date|on)$/i },
  { field: "Licence expiry date", category: "date", compare: true, aliases: /^(licen[cs]e )?(expiry|expiration|valid until|valid till|valid upto)( date)?$/i },
  { field: "Incorporation date", category: "date", compare: true, aliases: /^(date of )?incorporation( date)?$|^incorporated on$/i },
  { field: "Application date", category: "date", compare: true, aliases: /^(application|submission) date$|^date of application$/i },
  { field: "Revenue", category: "financial", compare: true, aliases: /^((annual|total|gross) )?(revenue|turnover|sales)( \(?fy ?\d{2,4}\)?)?$/i },
  { field: "Net profit", category: "financial", compare: true, aliases: /^(net )?(profit|income)( after tax)?( \(?fy ?\d{2,4}\)?)?$|^pat$/i },
  { field: "Total assets", category: "financial", compare: true, aliases: /^total assets$/i },
  { field: "Total liabilities", category: "financial", compare: true, aliases: /^total liabilities$/i },
  { field: "Requested loan amount", category: "financial", compare: true, aliases: /^(requested |proposed )?(loan|facility|credit) (amount|limit)$/i },
  { field: "Email", category: "contact", compare: true, aliases: /^(e-?mail|email address)$/i },
  { field: "Phone", category: "contact", compare: true, aliases: /^(phone|mobile|telephone|contact number)( number| no\.?)?$/i },
  { field: "Nature of business", category: "company", compare: true, aliases: /^(nature of business|business activity|industry)$/i },
];

/** Fields an onboarding pack is normally expected to contain somewhere. */
export const EXPECTED_FIELDS = ["Applicant name", "Company name", "Address", "PAN", "Licence number", "Licence expiry date", "Revenue"];

export function canonicalField(label: string): { field: string; category: FieldCategory; compare: boolean } {
  const clean = label.trim().replace(/\s+/g, " ").replace(/[:*]+$/, "");
  const def = FIELDS.find((f) => f.aliases.test(clean));
  return def ? { field: def.field, category: def.category, compare: def.compare } : { field: titleCase(clean), category: "other", compare: false };
}

function titleCase(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Parse INR-style amounts: "₹4,20,00,000", "Rs 4.2 crore", "INR 42 lakh", "4.2 million". */
export function parseAmount(raw: string): number | null {
  const s = raw.toLowerCase().replace(/,/g, "");
  const m = s.match(/(-?\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac|million|mn|m|thousand|k)?\b/);
  if (!m) return null;
  const n = Number(m[1]);
  const mult: Record<string, number> = { crore: 1e7, cr: 1e7, lakh: 1e5, lac: 1e5, million: 1e6, mn: 1e6, m: 1e6, thousand: 1e3, k: 1e3 };
  return n * (m[2] ? mult[m[2]] ?? 1 : 1);
}

export function parseDate(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); // Indian/UK day-first
  if (m) return iso(+m[3]!, +m[2]!, +m[1]!);
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s+(\d{4})/);
  if (m && MONTHS.includes(m[2]!)) return iso(+m[3]!, MONTHS.indexOf(m[2]!) + 1, +m[1]!);
  m = s.match(/^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS.includes(m[1]!)) return iso(+m[3]!, MONTHS.indexOf(m[1]!) + 1, +m[2]!);
  return null;
}
const iso = (y: number, mo: number, d: number) =>
  mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;

/** A comparable form of a value, so "₹4.2 Cr" equals "42,000,000" and "12/03/2024" equals "12 March 2024". */
export function normalizeValue(category: FieldCategory, field: string, value: string): string {
  if (category === "financial") {
    const n = parseAmount(value);
    if (n !== null) return String(Math.round(n));
  }
  if (category === "date") {
    const d = parseDate(value);
    if (d) return d;
  }
  if (field === "Phone") return value.replace(/\D/g, "").slice(-10);
  return value.toLowerCase()
    .replace(/\b(pvt|private)\b\.?/g, "private").replace(/\b(ltd|limited)\b\.?/g, "limited")
    .replace(/\broad\b/g, "rd").replace(/\bstreet\b/g, "st")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - dp[a.length]![b.length]! / Math.max(a.length, b.length);
}
