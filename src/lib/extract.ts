import type { Line } from './syllabus';

/** Reads a syllabus file in the browser and returns its lines. Nothing is uploaded. */

export const MAX_BYTES = 15 * 1024 * 1024;
export class ExtractError extends Error {}

export async function extractLines(file: File): Promise<Line[]> {
  if (file.size > MAX_BYTES) throw new ExtractError('That file is over 15 MB. Try a smaller copy.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return fromPdf(await file.arrayBuffer());
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return fromDocx(await file.arrayBuffer());
  if (name.endsWith('.doc')) throw new ExtractError('Old .doc files can’t be read. Open it in Word and use Save As → .docx, then try again.');
  if (/\.(txt|md|markdown)$/.test(name) || file.type.startsWith('text/')) return fromText(await file.text());
  throw new ExtractError('Use a PDF, a Word .docx file, or a plain .txt file.');
}

export function fromText(text: string): Line[] {
  return text.split(/\r?\n/).map(raw => {
    const h = /^(#{1,3})\s+(.*)$/.exec(raw);
    if (h) return { text: h[2], heading: h[1].length as 1 | 2 | 3 };
    const b = /^\s*[-*•]\s+(.*)$/.exec(raw);
    if (b) return { text: b[1], bullet: true };
    const cells = raw.includes('\t') ? raw.split('\t').map(c => c.trim()) : raw.includes(' | ') ? raw.split('|').map(c => c.trim()).filter((c, i, a) => c || (i > 0 && i < a.length - 1)) : undefined;
    return cells && cells.length > 1 ? { text: cells.join(' | '), cells } : { text: raw };
  }).filter(l => l.text.trim());
}

// ───────────── Word ─────────────

async function fromDocx(buf: ArrayBuffer): Promise<Line[]> {
  const mammoth = (await import('mammoth/mammoth.browser.min.js')).default as {
    convertToHtml: (i: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
  };
  const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
  const doc = new DOMParser().parseFromString(value, 'text/html');
  const out: Line[] = [];
  const txt = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const list = (ul: Element) => {
    for (const li of Array.from(ul.children)) {
      const own = Array.from(li.childNodes).filter(n => !(n instanceof Element && /^(ul|ol)$/i.test(n.tagName))).map(n => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
      if (own) out.push({ text: own, bullet: true });
      Array.from(li.children).filter(c => /^(ul|ol)$/i.test(c.tagName)).forEach(list);
    }
  };
  const walk = (parent: Element) => {
    for (const el of Array.from(parent.children)) {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) out.push({ text: txt(el), heading: Math.min(3, Number(tag[1])) as 1 | 2 | 3 });
      else if (tag === 'p') {
        const t = txt(el);
        // A short paragraph made entirely of bold text is almost always a heading in disguise
        const strong = el.children.length === 1 && el.firstElementChild!.tagName.toLowerCase() === 'strong' && txt(el.firstElementChild!) === t;
        if (t) out.push(strong && t.length < 90 ? { text: t, heading: 3 } : { text: t });
      } else if (tag === 'ul' || tag === 'ol') {
        list(el);
      } else if (tag === 'table') {
        for (const tr of Array.from(el.querySelectorAll('tr'))) {
          const cells = Array.from(tr.children).map(c => (c.innerHTML.replace(/<\/p>\s*<p>|<br\s*\/?>/gi, '; ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()).replace(/(?:;\s*)+$/, ''));
          if (cells.some(Boolean)) out.push({ text: cells.join(' | '), cells });
        }
      } else walk(el);
    }
  };
  walk(doc.body);
  if (!out.length) throw new ExtractError('I couldn’t find any text in that Word file.');
  return out;
}

// ───────────── PDF ─────────────

interface Item { str: string; x: number; y: number; size: number; w: number }

async function fromPdf(buf: ArrayBuffer): Promise<Line[]> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  let pdf;
  try { pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise; }
  catch (e) {
    const msg = String((e as Error)?.message || e);
    if (/password/i.test(msg)) throw new ExtractError('That PDF is password-protected. Remove the password and try again.');
    throw new ExtractError('I couldn’t open that PDF. It may be damaged.');
  }
  const pages = Math.min(pdf.numPages, 120);
  const perPage: Item[][] = [];
  const sizes: number[] = [];
  for (let p = 1; p <= pages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items: Item[] = [];
    for (const it of tc.items as Array<{ str?: string; transform?: number[]; height?: number; width?: number }>) {
      if (!it.str || !it.str.trim() || !it.transform) continue;
      const size = Math.abs(it.transform[3]) || it.height || 10;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], size, w: it.width ?? it.str.length * size * 0.5 });
      for (let k = 0; k < Math.min(it.str.length, 40); k++) sizes.push(Math.round(size * 2) / 2);
    }
    perPage.push(items);
  }
  if (!sizes.length) throw new ExtractError('That PDF has no readable text (it looks like a scan or a picture). Try a Word or text version.');

  // Most common text size = body text; bigger text = headings
  const tally = new Map<number, number>();
  sizes.forEach(s => tally.set(s, (tally.get(s) || 0) + 1));
  const body = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const bigs = [...new Set(sizes.filter(s => s >= body * 1.15))].sort((a, b) => b - a);

  const out: Line[] = [];
  let pageNo = 0;
  for (const items of perPage) {
    pageNo++;
    // group into visual lines by baseline
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: Item[][] = [];
    for (const it of items) {
      const last = rows[rows.length - 1];
      if (last && Math.abs(last[0].y - it.y) <= Math.max(2, it.size * 0.4)) last.push(it); else rows.push([it]);
    }
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      // split into cells wherever there is a wide gap
      const cells: { t: string; x: number }[] = [];
      let prevEnd = -Infinity;
      for (const it of row) {
        const gap = it.x - prevEnd;
        if (cells.length && gap < it.size * 0.8) cells[cells.length - 1].t += (gap > it.size * 0.15 ? ' ' : '') + it.str;
        else cells.push({ t: it.str, x: it.x });
        prevEnd = it.x + it.w;
      }
      const text = cells.map(c => c.t).join(' ').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const size = Math.max(...row.map(r => r.size));
      const level = bigs.indexOf(Math.round(size * 2) / 2);
      const heading = level >= 0 && text.length < 110 && cells.length === 1 ? (Math.min(level + 1, 3) as 1 | 2 | 3) : undefined;
      const bullet = /^[•·▪◦●○■□]\s*/.test(text) || /^[-–—*]\s+\S/.test(text);
      const line: Line = { text: text.replace(/^[•·▪◦●○■□]\s*/, ''), heading, bullet: bullet || undefined, xs: cells.map(c => c.x), y: row[0].y, page: pageNo };
      if (cells.length >= 2 && !heading) line.cells = cells.map(c => c.t.trim());
      out.push(line);
    }
  }
  return out;
}
