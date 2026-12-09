import type { PageSetup } from '../store';
import { fontCss, printCss } from './pageSetup';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function buildPrintHtml(html: string, pg: PageSetup, title: string) {
  const fonts = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter(l => l.href.includes('fonts.googleapis.com')).map(l => `<link rel="stylesheet" href="${esc(l.href)}">`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title || 'Document')}</title>${fonts}<style>
${printCss(pg)}
html,body{margin:0;padding:0}
body{font:${pg.fontSize}pt/1.5 ${fontCss(pg.font)};color:#1E1D1B;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.doc{column-count:${pg.cols};column-gap:1cm}
h1{font:700 30px 'Playfair Display',serif;margin:0 0 14px}h2{font:700 22px 'Playfair Display',serif;margin:22px 0 10px}h3{font-size:18px;margin:18px 0 8px}h4{font-size:16px;margin:16px 0 6px}
p{margin:0 0 .6em}
pre{background:#1F1B17;color:#EDE6D8;padding:12px 14px;border-radius:6px;font:12.5px/1.5 'IBM Plex Mono',monospace;white-space:pre-wrap;break-inside:avoid}
code{font-family:'IBM Plex Mono',monospace}
blockquote{border-left:3px solid #8C95A6;margin-left:0;padding-left:14px;color:#555}
table{border-collapse:collapse;width:100%;margin:.6em 0;table-layout:fixed}td,th{border:1px solid #999;padding:5px 8px;vertical-align:top}th{background:#EFE9DC;text-align:left}tr{break-inside:avoid}
img{max-width:100%;height:auto}img[data-align=center]{display:block;margin:0 auto}img[data-align=right]{display:block;margin-left:auto}img[data-align=left]{display:block}
mark{background:#FFE066}a{color:#1F4E9E}
ul[data-type=taskList]{list-style:none;padding-left:4px}ul[data-type=taskList] li{display:flex;gap:8px}ul[data-type=taskList] li>label{flex:none}
.page-break{break-after:page;height:0;overflow:hidden;visibility:hidden}.page-break span{display:none}
hr{border:0;border-top:1px solid #999;margin:1em 0}
</style></head><body><div class="doc">${html}</div></body></html>`;
}

/** Prints through a hidden frame so margins, page size, header and footer apply to the printed pages. */
export async function printDoc(html: string, pg: PageSetup, title: string) {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true'); f.title = 'print';
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  f.srcdoc = buildPrintHtml(html, pg, title);
  document.body.appendChild(f);
  await new Promise<void>(res => { f.onload = () => res(); });
  try { await f.contentDocument?.fonts?.ready; } catch { /* continue */ }
  const win = f.contentWindow!;
  win.addEventListener('afterprint', () => window.setTimeout(() => f.remove(), 300));
  win.focus(); win.print();
  window.setTimeout(() => f.remove(), 120_000);
}
