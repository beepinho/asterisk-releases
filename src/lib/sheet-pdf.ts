// The emergency sheet as a PDF file, drawn here so it needs no printer and no browser:
// A4 pages, the same layout as on screen, an account never split across two pages.
// Built-in PDF fonts are used (Helvetica, Courier), which cover Western European text;
// a character outside that set is printed as "?" rather than breaking the file.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { t } from "@/i18n";

export type SheetLine = { label: string; value: string; secret: boolean };
export type SheetAccount = { name: string; lines: SheetLine[] };

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 36; // 12.7 mm
const LABEL_W = 0.36;
const GAP = 8;
const BLACK = rgb(0, 0, 0);
const GREY = rgb(0.27, 0.27, 0.27);
const LIGHT = rgb(0.47, 0.47, 0.47);
const RULE = rgb(0.73, 0.73, 0.73);

// Helvetica knows WinAnsi only; anything else becomes "?"
function safe(s: string, font: PDFFont): string {
  let out = "";
  for (const ch of s) {
    if (ch === "\n" || ch === "\r" || ch === "\t") { out += ch === "\t" ? "  " : ch; continue; } // line breaks are handled by wrap()
    try { font.encodeText(ch); out += ch; } catch { out += "?"; }
  }
  return out;
}

// word-wrap to a width (long unbroken strings, like passwords, are split by character)
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      const tryLine = line + word;
      if (font.widthOfTextAtSize(tryLine, size) <= width) { line = tryLine; continue; }
      if (line.trim()) { lines.push(line.trimEnd()); line = ""; }
      if (font.widthOfTextAtSize(word, size) <= width) { line = word.trimStart(); continue; }
      // too long for a whole line: break it up
      let piece = "";
      for (const ch of word) {
        if (font.widthOfTextAtSize(piece + ch, size) > width) { lines.push(piece); piece = ch; } else piece += ch;
      }
      line = piece;
    }
    lines.push(line.trimEnd());
  }
  return lines.length ? lines : [""];
}

type Row = { label: string; lines: string[]; font: PDFFont; size: number };
type Block = { name: string; rows: Row[]; height: number };

export async function buildSheetPdf(accounts: SheetAccount[], date: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(t("Asterisk emergency sheet"));
  pdf.setProducer("Asterisk");
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  const contentW = A4.w - 2 * MARGIN;
  const labelW = contentW * LABEL_W;
  const valueW = contentW - labelW - GAP;
  const lineH = (size: number) => size * 1.4;

  // measure every account first
  const blocks: Block[] = accounts.map((a) => {
    const rows: Row[] = a.lines.map((l) => {
      const font = l.secret ? mono : sans;
      const size = l.secret ? 10 : 10.5;
      return { label: safe(l.label, sans), lines: wrap(safe(l.value, font), font, size, valueW), font, size };
    });
    let h = 7 + lineH(11.5) + 3; // top rule + name
    if (rows.length) for (const r of rows) h += Math.max(lineH(9.5), r.lines.length * lineH(r.size)) + 1;
    else h += lineH(10.5);
    h += 8;
    return { name: safe(a.name, bold), rows, height: h };
  });

  const headH = lineH(16) + 2 + lineH(9) + 10;
  const footH = 22;
  const usable = A4.h - 2 * MARGIN - footH;

  // cut into pages
  const pages: Block[][] = [[]];
  let used = headH;
  for (const b of blocks) {
    if (used + b.height > usable && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(b);
    used += b.height;
  }

  const draw = (page: PDFPage, text: string, x: number, y: number, font: PDFFont, size: number, color = BLACK) =>
    page.drawText(text, { x, y: y - size, font, size, color });

  pages.forEach((list, n) => {
    const page = pdf.addPage([A4.w, A4.h]);
    let y = A4.h - MARGIN;
    if (n === 0) {
      draw(page, safe(t("Asterisk emergency sheet"), bold), MARGIN, y, bold, 16);
      y -= lineH(16) + 2;
      draw(page, safe(t("Printed on {date}. Keep this paper locked away. Anyone who reads it can sign in to these accounts.", { date }), sans), MARGIN, y, sans, 9, GREY);
      y -= lineH(9) + 10;
      if (!accounts.length) draw(page, safe(t("There are no accounts yet."), sans), MARGIN, y, sans, 10.5, GREY);
    }
    for (const b of list) {
      page.drawLine({ start: { x: MARGIN, y }, end: { x: A4.w - MARGIN, y }, thickness: 0.6, color: RULE });
      y -= 7;
      draw(page, b.name, MARGIN, y, bold, 11.5);
      y -= lineH(11.5) + 3;
      if (!b.rows.length) {
        draw(page, safe(t("Nothing saved for this account"), sans), MARGIN, y, sans, 10.5, LIGHT);
        y -= lineH(10.5);
      }
      for (const r of b.rows) {
        draw(page, r.label, MARGIN, y, sans, 9.5, GREY);
        let vy = y;
        for (const ln of r.lines) { draw(page, ln, MARGIN + labelW + GAP, vy, r.font, r.size); vy -= lineH(r.size); }
        y -= Math.max(lineH(9.5), r.lines.length * lineH(r.size)) + 1;
      }
      y -= 8;
    }
    const foot = safe(t("Page {n} of {total}", { n: n + 1, total: pages.length }), sans);
    page.drawText(foot, { x: (A4.w - sans.widthOfTextAtSize(foot, 8.5)) / 2, y: MARGIN - 6, font: sans, size: 8.5, color: LIGHT });
  });

  return pdf.save();
}
