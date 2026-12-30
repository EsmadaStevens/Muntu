// Extracts the text of law/pdfs/employment-code-act-2019.pdf into law/sources/employment-code-2019.txt.
// Run by hand: node scripts/extract-law.mjs. A dev tool only; it is not part of the build and nothing here is shipped.
// SI 49 of 2023 is a scan with no text layer, so its text comes from OCR (law/sources/si-49-2023.txt), not from this script.
import { readFileSync, writeFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const input = 'law/pdfs/employment-code-act-2019.pdf';
const output = 'law/sources/employment-code-2019.txt';

const doc = await getDocument({ data: new Uint8Array(readFileSync(input)), useSystemFonts: true }).promise;
const pages = [];
for (let n = 1; n <= doc.numPages; n += 1) {
  const content = await (await doc.getPage(n)).getTextContent();
  const lines = [];
  let line = '';
  let lastY = null;
  for (const item of content.items) {
    if (!('str' in item)) continue;
    // The side headings in the margin are set smaller (under 10 pt) than the law itself (11 pt). They are not part of the text.
    if (Math.abs(item.transform[0]) < 10 && item.str.trim() !== '') continue;
    const y = item.transform[5];
    if (lastY !== null && Math.abs(y - lastY) > 2) {
      lines.push(line.trim());
      line = '';
    }
    line += item.str;
    if (item.hasEOL) {
      lines.push(line.trim());
      line = '';
      lastY = null;
    } else lastY = y;
  }
  if (line.trim() !== '') lines.push(line.trim());
  // The running head or foot of each page (for example Employment Code [No. 3 of 2019 80 or 94 No. 3 of 2019 Employment Code) is not part of the law.
  const running = (l) => l.length < 45 && /No\.( 3)? of 20(19|16)/.test(l) && (/Employment Code/.test(l) || /\d+$/.test(l));
  pages.push(lines.filter((l) => l !== '' && !running(l)).join('\n'));
}
writeFileSync(output, `${pages.join('\n\n')}\n`, 'utf8');
console.log(`${doc.numPages} pages, ${pages.join('').length} characters written to ${output}`);
