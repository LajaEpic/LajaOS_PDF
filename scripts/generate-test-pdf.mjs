/**
 * Generates multi-page sample PDFs for stress-testing PDF Ultra Splitter.
 * Uses the vendored vendor/pdf-lib.min.js (zero npm install required).
 *
 * Outputs:
 *   - test-samples/sample-150-pages.pdf
 *   - test-samples/sample-500-pages.pdf
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const VENDOR_PDF_LIB = path.join(ROOT, 'vendor', 'pdf-lib.min.js');
const OUT_DIR = path.join(ROOT, 'test-samples');
const require = createRequire(import.meta.url);

function loadVendoredPdfLib() {
  // Load via CommonJS require so Array/Uint8Array share the host realm
  const pdfLib = require(VENDOR_PDF_LIB);
  if (!pdfLib || !pdfLib.PDFDocument) {
    throw new Error('Failed to load PDFDocument from vendored pdf-lib.min.js');
  }
  return pdfLib;
}

const SECTION_COLORS = [
  [0.12, 0.44, 0.92], // Blue
  [0.09, 0.64, 0.72], // Cyan-Teal
  [0.18, 0.63, 0.26], // Green
  [0.54, 0.36, 0.96], // Violet
  [0.88, 0.48, 0.12], // Amber
  [0.82, 0.24, 0.36], // Rose
];

async function generateSample(PDFLib, totalPages, outputPath) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle(`PDF Ultra Splitter Sample (${totalPages} Pages)`);
  doc.setCreator('scripts/generate-test-pdf.mjs');

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  // Standard A4 portrait in points
  const width = 595.28;
  const height = 841.89;

  for (let i = 1; i <= totalPages; i++) {
    const page = doc.addPage([width, height]);
    const sectionIdx = Math.floor((i - 1) / 25);
    const [cr, cg, cb] = SECTION_COLORS[sectionIdx % SECTION_COLORS.length];
    const sectionStart = sectionIdx * 25 + 1;
    const sectionEnd = Math.min(totalPages, sectionStart + 24);

    // Subtle page border frame
    page.drawRectangle({
      x: 24,
      y: 24,
      width: width - 48,
      height: height - 48,
      borderColor: rgb(0.84, 0.87, 0.91),
      borderWidth: 1.5,
      color: rgb(1, 1, 1),
    });

    // Color-coded top section header band (changes every 25 pages)
    page.drawRectangle({
      x: 24,
      y: height - 118,
      width: width - 48,
      height: 94,
      color: rgb(cr, cg, cb),
    });

    const sectionTitle = `SECTION ${sectionIdx + 1}  •  PAGES ${sectionStart}-${sectionEnd}`;
    page.drawText(sectionTitle, {
      x: 50,
      y: height - 66,
      size: 16,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    page.drawText(`PDF ULTRA SPLITTER TEST DOCUMENT  (${totalPages} TOTAL PAGES)`, {
      x: 50,
      y: height - 92,
      size: 11,
      font: fontRegular,
      color: rgb(0.92, 0.96, 1),
    });

    // Big bold centered page label for unmistakable thumbnail verification
    const mainLabel = `PAGE ${i} / ${totalPages}`;
    const mainSize = i >= 100 ? 52 : 58;
    const mainWidth = fontBold.widthOfTextAtSize(mainLabel, mainSize);
    page.drawText(mainLabel, {
      x: (width - mainWidth) / 2,
      y: height / 2 + 24,
      size: mainSize,
      font: fontBold,
      color: rgb(0.09, 0.12, 0.17),
    });

    // Accent bar under main label
    page.drawRectangle({
      x: (width - 220) / 2,
      y: height / 2 - 2,
      width: 220,
      height: 8,
      color: rgb(cr, cg, cb),
    });

    // Secondary big numeric badge
    const badgeText = `#${String(i).padStart(String(totalPages).length, '0')}`;
    const badgeSize = 36;
    const badgeWidth = fontBold.widthOfTextAtSize(badgeText, badgeSize);
    page.drawText(badgeText, {
      x: (width - badgeWidth) / 2,
      y: height / 2 - 58,
      size: badgeSize,
      font: fontBold,
      color: rgb(cr, cg, cb),
    });

    // Progress bar inside body showing page position in document
    const barX = 64;
    const barY = 170;
    const barW = width - 128;
    const barH = 14;
    page.drawRectangle({
      x: barX,
      y: barY,
      width: barW,
      height: barH,
      color: rgb(0.91, 0.93, 0.96),
    });
    page.drawRectangle({
      x: barX,
      y: barY,
      width: Math.max(4, barW * (i / totalPages)),
      height: barH,
      color: rgb(cr, cg, cb),
    });

    const pct = ((i / totalPages) * 100).toFixed(1);
    page.drawText(`Document progress: ${pct}%  |  Parity: ${i % 2 === 0 ? 'EVEN' : 'ODD'}`, {
      x: barX,
      y: barY + 24,
      size: 11,
      font: fontRegular,
      color: rgb(0.32, 0.37, 0.44),
    });

    // Footer text
    page.drawText(`Sample Test PDF • Page ${i} of ${totalPages}`, {
      x: 50,
      y: 48,
      size: 10,
      font: fontRegular,
      color: rgb(0.45, 0.5, 0.56),
    });
    const footerRight = `SEC-${sectionIdx + 1}`;
    const rightW = fontBold.widthOfTextAtSize(footerRight, 10);
    page.drawText(footerRight, {
      x: width - 50 - rightW,
      y: 48,
      size: 10,
      font: fontBold,
      color: rgb(cr, cg, cb),
    });
  }

  const bytes = await doc.save({ useObjectStreams: true });
  fs.writeFileSync(outputPath, bytes);
  return bytes.byteLength;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const PDFLib = loadVendoredPdfLib();

  const targets = [
    { pages: 150, file: path.join(OUT_DIR, 'sample-150-pages.pdf') },
    { pages: 500, file: path.join(OUT_DIR, 'sample-500-pages.pdf') },
  ];

  for (const t of targets) {
    const start = Date.now();
    const sizeBytes = await generateSample(PDFLib, t.pages, t.file);
    // Verify by reloading with pdf-lib
    const reloadedBytes = fs.readFileSync(t.file);
    const verified = await PDFLib.PDFDocument.load(reloadedBytes, { updateMetadata: false });
    const verifiedPages = verified.getPageCount();
    const elapsed = Date.now() - start;
    console.log(
      `Generated ${path.relative(ROOT, t.file)}: ${verifiedPages} pages verified, ${(sizeBytes / 1024).toFixed(1)} KB (${elapsed} ms)`
    );
    if (verifiedPages !== t.pages) {
      throw new Error(`Page count mismatch for ${t.file}: expected ${t.pages}, got ${verifiedPages}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
