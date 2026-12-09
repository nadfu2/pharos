import type { Paragraph as ParagraphT, Table as TableT, TextRun as TextRunT, ParagraphChild } from 'docx';
import TurndownService from 'turndown';
import { DEFAULT_PAGE, type PageSetup } from '../store';
import { PAGE_CM, firstFont } from '../doc/pageSetup';

type PMNode = { type: string; attrs?: Record<string, any>; text?: string; marks?: { type: string; attrs?: Record<string, any> }[]; content?: PMNode[] };

export function toMarkdown(html: string) {
  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  td.addRule('taskItem', { filter: n => n.nodeName === 'LI' && (n as HTMLElement).getAttribute('data-type') === 'taskItem', replacement: (c, n) => `- [${(n as HTMLElement).getAttribute('data-checked') === 'true' ? 'x' : ' '}] ${c.trim()}\n` });
  td.addRule('strike', { filter: ['s', 'del'] as any, replacement: c => `~~${c}~~` });
  td.addRule('table', {
    filter: 'table',
    replacement: (_c, n) => {
      const rows = [...(n as HTMLElement).querySelectorAll('tr')].map(r => [...r.children].map(c => (c.textContent || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()));
      if (!rows.length) return '';
      const w = Math.max(...rows.map(r => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`;
      return `\n\n${[line(rows[0]), `| ${Array(w).fill('---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n')}\n\n`;
    },
  });
  return td.turndown(html);
}

type DocxLib = typeof import('docx');
let D: DocxLib;
const CM = 567; // twips per cm
const imgCache = new Map<string, { data: Uint8Array; type: 'png' | 'jpg' | 'gif' | 'bmp'; w: number; h: number } | null>();

const hex = (c?: string | null) => {
  if (!c) return undefined; const m = c.trim();
  if (/^#[0-9a-f]{6}$/i.test(m)) return m.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(m)) return m.slice(1).split('').map(x => x + x).join('').toUpperCase();
  const r = m.match(/^rgb\((\d+)[ ,]+(\d+)[ ,]+(\d+)\)$/i); if (r) return r.slice(1, 4).map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  return undefined;
};

async function loadImages(n: PMNode) {
  const srcs: string[] = [];
  const walk = (x: PMNode) => { if (x.type === 'image' && x.attrs?.src) srcs.push(x.attrs.src); x.content?.forEach(walk); };
  walk(n);
  await Promise.all([...new Set(srcs)].map(async src => {
    if (imgCache.has(src)) return;
    try {
      let bytes: Uint8Array; let mime = '';
      if (src.startsWith('data:')) {
        const m = src.match(/^data:([^;,]+)(;base64)?,(.*)$/s); if (!m) throw 0; mime = m[1];
        if (m[2]) { const bin = atob(m[3]); bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0)); } else bytes = new TextEncoder().encode(decodeURIComponent(m[3]));
      } else { const r = await fetch(src); if (!r.ok) throw 0; mime = r.headers.get('content-type') || ''; bytes = new Uint8Array(await r.arrayBuffer()); }
      const type = /png/.test(mime) ? 'png' : /jpe?g/.test(mime) ? 'jpg' : /gif/.test(mime) ? 'gif' : /bmp/.test(mime) ? 'bmp' : null;
      if (!type) { imgCache.set(src, null); return; } // webp and svg are not supported in Word files by this exporter
      const blob = new Blob([bytes as BlobPart], { type: mime }); const bmp = await createImageBitmap(blob);
      imgCache.set(src, { data: bytes, type, w: bmp.width, h: bmp.height }); bmp.close?.();
    } catch { imgCache.set(src, null); }
  }));
}

function runs(nodes: PMNode[] = [], base: { code?: boolean; size?: number; bold?: boolean } = {}, contentWidthPx = 600): ParagraphChild[] {
  return nodes.flatMap((n): ParagraphChild[] => {
    if (n.type === 'hardBreak') return [new D.TextRun({ text: '', break: 1 })];
    if (n.type === 'image') {
      const im = imgCache.get(n.attrs?.src);
      if (!im) return [new D.TextRun({ text: `[picture: ${n.attrs?.alt || 'not embedded'}]`, italics: true })];
      const wAttr = n.attrs?.width as string | null;
      let w = im.w; if (wAttr) w = wAttr.endsWith('%') ? contentWidthPx * parseFloat(wAttr) / 100 : parseFloat(wAttr) || im.w;
      w = Math.min(w, contentWidthPx); const h = w * im.h / im.w;
      return [new D.ImageRun({ type: im.type, data: im.data, transformation: { width: Math.round(w), height: Math.round(h) }, altText: { title: n.attrs?.alt || 'picture', description: n.attrs?.alt || 'picture', name: 'picture' } } as any)];
    }
    if (n.type !== 'text' || !n.text) return [];
    const mk = (t: string) => n.marks?.find(m => m.type === t);
    const ts = mk('textStyle')?.attrs || {};
    const mono = base.code || !!mk('code');
    const size = ts.fontSize ? Math.round(parseFloat(ts.fontSize) * 2) : base.size;
    const run = new D.TextRun({
      text: n.text, bold: !!mk('bold') || base.bold, italics: !!mk('italic'), strike: !!mk('strike'),
      underline: mk('underline') ? {} : undefined, subScript: !!mk('subscript'), superScript: !!mk('superscript'),
      font: mono ? 'Courier New' : ts.fontFamily ? firstFont(ts.fontFamily) : undefined,
      color: hex(ts.color) ?? (mk('link') ? '1F4E9E' : undefined), size,
      shading: mk('highlight') ? { type: D.ShadingType.CLEAR, color: 'auto', fill: hex(mk('highlight')!.attrs?.color) || 'FFE066' } : undefined,
    });
    const link = mk('link');
    return [link?.attrs?.href ? new D.ExternalHyperlink({ link: link.attrs.href, children: [run as TextRunT] }) : run];
  });
}

const ALIGN = () => ({ left: D.AlignmentType.LEFT, center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, justify: D.AlignmentType.JUSTIFIED } as Record<string, any>);
const headings = () => [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4, D.HeadingLevel.HEADING_5, D.HeadingLevel.HEADING_6];

function paraProps(n: PMNode, extraLeft = 0) {
  const a = n.attrs || {};
  const spacing: any = {};
  if (a.lineHeight) { spacing.line = Math.round(parseFloat(a.lineHeight) * 240); spacing.lineRule = D.LineRuleType.AUTO; }
  if (a.spaceBefore != null) spacing.before = Math.round(a.spaceBefore * 20);
  if (a.spaceAfter != null) spacing.after = Math.round(a.spaceAfter * 20);
  const indent: any = {};
  const left = Math.round(((a.indentLeft || 0) * CM) + extraLeft);
  if (left) indent.left = left;
  if (a.indentRight) indent.right = Math.round(a.indentRight * CM);
  if (a.firstLine) { if (a.firstLine > 0) indent.firstLine = Math.round(a.firstLine * CM); else indent.hanging = Math.round(-a.firstLine * CM); }
  return {
    alignment: a.textAlign ? ALIGN()[a.textAlign] : undefined,
    spacing: Object.keys(spacing).length ? spacing : undefined,
    indent: Object.keys(indent).length ? indent : undefined,
  };
}

type Ctx = { widthPx: number; listSeq: { n: number }; defaultSize: number };
type Block = ParagraphT | TableT;

function blocks(nodes: PMNode[] = [], cx: Ctx, depth = 0, quote = false): Block[] {
  const out: Block[] = [];
  const quoteProps = quote ? { indent: { left: 360 }, border: { left: { color: '8C95A6', space: 8, style: 'single', size: 12 } } } as any : {};
  nodes.forEach(n => {
    switch (n.type) {
      case 'heading':
        out.push(new D.Paragraph({ heading: headings()[(n.attrs?.level || 1) - 1], ...paraProps(n), children: runs(n.content, {}, cx.widthPx) }));
        break;
      case 'paragraph':
        out.push(new D.Paragraph({ ...paraProps(n), ...quoteProps, children: runs(n.content, {}, cx.widthPx) }));
        break;
      case 'pageBreak':
        out.push(new D.Paragraph({ children: [new D.PageBreak()] }));
        break;
      case 'image':
        out.push(new D.Paragraph({ alignment: ALIGN()[n.attrs?.align || 'left'], children: runs([n], {}, cx.widthPx) }));
        break;
      case 'blockquote':
        out.push(...blocks(n.content, cx, depth, true));
        break;
      case 'codeBlock': {
        const text = (n.content || []).map(c => c.text || '').join('');
        text.split('\n').forEach(line => out.push(new D.Paragraph({
          shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: 'F3EDE1' }, spacing: { before: 0, after: 0 },
          children: [new D.TextRun({ text: line || ' ', font: 'Courier New', size: 19 })],
        })));
        out.push(new D.Paragraph({ children: [] }));
        break;
      }
      case 'bulletList': case 'orderedList': case 'taskList': {
        const ordered = n.type === 'orderedList'; const inst = ordered ? ++cx.listSeq.n : 0;
        (n.content || []).forEach((li, idx) => {
          const checked = li.attrs?.checked;
          (li.content || []).forEach((c, ci) => {
            if (c.type === 'paragraph') {
              const kids = runs(c.content, {}, cx.widthPx);
              if (n.type === 'taskList') out.push(new D.Paragraph({ ...paraProps(c, 360 * (depth + 1)), children: [new D.TextRun(ci === 0 ? (checked ? '☒ ' : '☐ ') : ''), ...kids] }));
              else if (ordered) out.push(new D.Paragraph({ ...paraProps(c), ...(ci === 0 ? { numbering: { reference: 'pharos-num', level: Math.min(depth, 8), instance: inst } } : { indent: { left: 360 * (depth + 1) } }), children: kids }));
              else out.push(new D.Paragraph({ ...paraProps(c), ...(ci === 0 ? { bullet: { level: Math.min(depth, 8) } } : { indent: { left: 360 * (depth + 1) } }), children: kids }));
              void idx;
            } else out.push(...blocks([c], cx, depth + 1, quote));
          });
        });
        break;
      }
      case 'table': {
        const rows = (n.content || []).map(r => new D.TableRow({
          tableHeader: r.content?.every(c => c.type === 'tableHeader'),
          children: (r.content || []).map(cell => new D.TableCell({
            columnSpan: (cell.attrs?.colspan ?? 1) > 1 ? cell.attrs!.colspan : undefined,
            rowSpan: (cell.attrs?.rowspan ?? 1) > 1 ? cell.attrs!.rowspan : undefined,
            shading: cell.attrs?.backgroundColor ? { type: D.ShadingType.CLEAR, color: 'auto', fill: hex(cell.attrs.backgroundColor) } : cell.type === 'tableHeader' ? { type: D.ShadingType.CLEAR, color: 'auto', fill: 'EFE9DC' } : undefined,
            margins: { top: 60, bottom: 60, left: 100, right: 100 },
            children: ((): Block[] => { const b = blocks(cell.content, { ...cx, widthPx: cx.widthPx / Math.max(1, r.content?.length || 1) }, depth, quote) as ParagraphT[]; return b.length ? b : [new D.Paragraph({ children: [] })]; })() as ParagraphT[],
          })),
        }));
        out.push(new D.Table({ rows, width: { size: 100, type: D.WidthType.PERCENTAGE } }));
        out.push(new D.Paragraph({ children: [] }));
        break;
      }
      case 'horizontalRule':
        out.push(new D.Paragraph({ border: { bottom: { color: '999999', space: 1, style: 'single', size: 6 } }, children: [] }));
        break;
      default:
        if (n.content) out.push(...blocks(n.content, cx, depth, quote));
    }
  });
  return out;
}

export async function toDocx(json: PMNode, page: PageSetup = DEFAULT_PAGE) {
  D = await import('docx'); // loaded only when someone exports to Word
  await loadImages(json);
  const [wc, hc] = PAGE_CM[page.size];
  const widthCm = (page.landscape ? hc : wc) - page.left - page.right;
  const cx: Ctx = { widthPx: Math.max(100, widthCm * 96 / 2.54), listSeq: { n: 0 }, defaultSize: page.fontSize * 2 };
  const small = (t: string) => new D.TextRun({ text: t, size: 20, color: '555555' });
  const header = page.header.trim() ? { default: new D.Header({ children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [small(page.header)] })] }) } : undefined;
  const footKids = [] as any[];
  if (page.footer.trim()) footKids.push(small(page.footer));
  if (page.numbers) footKids.push(small(page.footer.trim() ? '  ·  Page ' : 'Page '), new D.TextRun({ children: [D.PageNumber.CURRENT], size: 20, color: '555555' }));
  const footer = footKids.length ? { default: new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: footKids })] }) } : undefined;
  const levels = Array.from({ length: 9 }, (_, level) => ({
    level, format: D.LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: D.AlignmentType.START,
    style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 260 } } },
  }));
  const doc = new D.Document({
    creator: 'Pharos',
    styles: { default: { document: { run: { font: firstFont(page.font), size: cx.defaultSize } } } },
    numbering: { config: [{ reference: 'pharos-num', levels }] },
    sections: [{
      properties: {
        page: {
          size: { width: Math.round(wc * CM), height: Math.round(hc * CM), orientation: page.landscape ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT },
          margin: { top: Math.round(page.top * CM), right: Math.round(page.right * CM), bottom: Math.round(page.bottom * CM), left: Math.round(page.left * CM), header: 708, footer: 708 },
        },
        column: page.cols > 1 ? { count: page.cols, space: 567 } : undefined,
      },
      headers: header, footers: footer,
      children: blocks(json.content, cx),
    }],
  });
  return D.Packer.toBlob(doc);
}
