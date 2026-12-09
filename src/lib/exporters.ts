import type { Paragraph as ParagraphT, TextRun as TextRunT } from 'docx';
import TurndownService from 'turndown';

type PMNode = { type: string; attrs?: Record<string, any>; text?: string; marks?: { type: string }[]; content?: PMNode[] };

export function toMarkdown(html: string) {
  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  return td.turndown(html);
}

type DocxLib = typeof import('docx');
let D: DocxLib;

function runs(nodes: PMNode[] = [], code = false): TextRunT[] {
  return nodes.flatMap(n => {
    if (n.type === 'hardBreak') return [new D.TextRun({ text: '', break: 1 })];
    if (n.type !== 'text' || !n.text) return [];
    const has = (t: string) => !!n.marks?.some(m => m.type === t);
    const mono = code || has('code');
    return [new D.TextRun({
      text: n.text, bold: has('bold'), italics: has('italic'), strike: has('strike'),
      underline: has('underline') ? {} : undefined, font: mono ? 'Courier New' : undefined,
    })];
  });
}

const headings = () => [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4, D.HeadingLevel.HEADING_5, D.HeadingLevel.HEADING_6];

function blocks(nodes: PMNode[] = [], depth = 0, ordered = false): ParagraphT[] {
  const out: ParagraphT[] = [];
  nodes.forEach((n, idx) => {
    switch (n.type) {
      case 'heading':
        out.push(new D.Paragraph({ heading: headings()[(n.attrs?.level || 1) - 1], children: runs(n.content) }));
        break;
      case 'paragraph':
        out.push(new D.Paragraph({ children: runs(n.content) }));
        break;
      case 'blockquote':
        out.push(...blocks(n.content, depth).map(p => p));
        break;
      case 'codeBlock': {
        const text = (n.content || []).map(c => c.text || '').join('');
        text.split('\n').forEach(line => out.push(new D.Paragraph({
          shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: 'F3EDE1' },
          spacing: { before: 0, after: 0 },
          children: [new D.TextRun({ text: line || ' ', font: 'Courier New', size: 19 })],
        })));
        out.push(new D.Paragraph({ children: [] }));
        break;
      }
      case 'bulletList':
      case 'orderedList':
        out.push(...blocks(n.content, depth, n.type === 'orderedList'));
        break;
      case 'listItem':
        (n.content || []).forEach((c, ci) => {
          if (c.type === 'paragraph') {
            const r = runs(c.content);
            out.push(ordered
              ? new D.Paragraph({ indent: { left: 360 * (depth + 1) }, children: [new D.TextRun(ci === 0 ? `${idx + 1}. ` : ''), ...r] })
              : new D.Paragraph({ bullet: { level: depth }, children: r }));
          } else out.push(...blocks([c], depth + 1));
        });
        break;
      case 'horizontalRule':
        out.push(new D.Paragraph({ border: { bottom: { color: '999999', space: 1, style: 'single', size: 6 } }, children: [] }));
        break;
      default:
        if (n.content) out.push(...blocks(n.content, depth));
    }
  });
  return out;
}

export async function toDocx(json: PMNode) {
  D = await import('docx'); // loaded only when someone exports to Word
  const doc = new D.Document({ sections: [{ children: blocks(json.content) }] });
  return D.Packer.toBlob(doc);
}
