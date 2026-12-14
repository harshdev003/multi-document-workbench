import type { FieldCategory } from "../contracts.js";

const RULES: [RegExp, FieldCategory[]][] = [
  [/financ|revenue|turnover|profit|asset|liabilit|amount|value|loan/i, ["financial"]],
  [/date|deadline|expir|timeline/i, ["date"]],
  [/obligation|covenant|must|requirement|duties/i, ["obligation"]],
  [/\bname|identity|kyc|pan\b/i, ["identity", "company"]],
  [/address|location/i, ["address"]],
  [/licen[cs]e|gst|registration|permit/i, ["licence"]],
  [/contact|email|phone/i, ["contact"]],
];

/** Which categories the user's instruction is about. Empty = everything. */
export function focusFromInstruction(instruction: string): FieldCategory[] {
  const set = new Set<FieldCategory>();
  for (const [re, cats] of RULES) if (re.test(instruction)) cats.forEach((c) => set.add(c));
  return [...set];
}
