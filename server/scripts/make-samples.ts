/**
 * Generates the SYNTHETIC sample documents in /samples. All names, numbers and
 * addresses are invented. Discrepancies are planted on purpose (see README).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts } from "pdf-lib";

const dir = fileURLToPath(new URL("../../samples/", import.meta.url));
mkdirSync(`${dir}invalid`, { recursive: true });

async function pdf(name: string, title: string, lines: string[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  page.drawText(title, { x: 50, y: 790, size: 16, font: bold });
  lines.forEach((l, i) => page.drawText(l, { x: 50, y: 750 - i * 22, size: 11, font }));
  writeFileSync(`${dir}${name}`, await doc.save());
}

writeFileSync(`${dir}01_application_form.txt`, `BUSINESS ACCOUNT ONBOARDING - APPLICATION FORM (SYNTHETIC)

Applicant Name: Ananya R. Kulkarni
Date of Birth: 14/08/1986
PAN: ABCPK1234F
Company Name: Sunrise Agro Exports Pvt Ltd
Nature of Business: Export of processed agricultural produce
Registered Address: Plot 14, MIDC Industrial Area, Nashik 422010
Email: accounts@sunrise-agro.example
Phone: +91 98220 11223
Trade Licence Number: TL/NSK/2023/04417
Licence Expiry Date: 31 March 2027
Annual Revenue: Rs 4.2 crore
Requested Loan Amount: INR 75 lakh
Application Date: 02/12/2026

Declaration: The applicant shall notify the bank of any change in ownership within 30 days.
`);

writeFileSync(`${dir}03_financial_statement_FY2025.csv`, `Field,Value
Company Name,Sunrise Agro Exports Private Limited
Financial Year,FY2025
Revenue (FY2025),"38,500,000"
Net Profit (FY2025),"3,100,000"
Total Assets,"52,000,000"
Total Liabilities,"29,750,000"
GSTIN,27ABCPK1234F1Z5
Auditor,Mehta & Iyer Chartered Accountants (synthetic)
`);

writeFileSync(`${dir}05_facility_terms.md`, `# Working Capital Facility - Key Terms (SYNTHETIC)

Company Name: Sunrise Agro Exports Pvt Ltd
Facility Limit: INR 75 lakh

The borrower must submit audited financial statements within 180 days of each financial year end.
The borrower shall maintain a minimum current ratio of 1.25 at all times.
The borrower agrees to keep the trade licence valid for the full tenor of the facility.
Facility review is scheduled for 15 January 2027.
`);

writeFileSync(`${dir}invalid/fake.pdf`, "this is not really a pdf");
writeFileSync(`${dir}invalid/binary.txt`, Buffer.from([0x00, 0x01, 0x02, 0xff]));

await pdf("02_trade_licence.pdf", "MUNICIPAL TRADE LICENCE (SYNTHETIC)", [
  "Licence Number: TL/NSK/2023/04471",
  "Business Name: Sunrise Agro Export Pvt. Ltd.",
  "Proprietor: Ananya R. Kulkarni",
  "Premises Address: Plot 41, MIDC Industrial Area, Nashik 422010",
  "Nature of Business: Export of processed agricultural produce",
  "Licence Issue Date: 01/04/2023",
  "Valid Until: 31/03/2027",
  "The licensee must display this licence at the business premises.",
]);

await pdf("04_bank_reference_letter.pdf", "BANK REFERENCE LETTER (SYNTHETIC)", [
  "Date of Issue: 20 November 2026",
  "Account Holder: Ananya Kulkarni",
  "PAN: ABCPK1234F",
  "Company Name: Sunrise Agro Exports Pvt Ltd",
  "Address: Plot 14, MIDC Industrial Area, Nashik 422010",
  "Phone: 9822011223",
  "Relationship since 2019. Conduct of account has been satisfactory.",
]);

console.log(`Synthetic samples written to ${dir}`);
