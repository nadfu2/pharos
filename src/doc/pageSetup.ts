import { DEFAULT_PAGE, type PageSetup } from '../store';

export const PAGE_CM: Record<PageSetup['size'], [number, number]> = {
  a4: [21, 29.7], letter: [21.59, 27.94], legal: [21.59, 35.56], a5: [14.8, 21],
};
export const SIZE_LABEL: Record<PageSetup['size'], string> = { a4: 'A4 (21 × 29.7 cm)', letter: 'Letter (21.6 × 27.9 cm)', legal: 'Legal (21.6 × 35.6 cm)', a5: 'A5 (14.8 × 21 cm)' };
export const PX_PER_CM = 96 / 2.54;
export const MARGIN_PRESETS: { name: string; v: [number, number, number, number] }[] = [
  { name: 'Normal', v: [2.54, 2.54, 2.54, 2.54] },
  { name: 'Narrow', v: [1.27, 1.27, 1.27, 1.27] },
  { name: 'Moderate', v: [2.54, 1.91, 2.54, 1.91] },
  { name: 'Wide', v: [2.54, 5.08, 2.54, 5.08] },
];
export const FONTS = [
  { name: 'Inter', css: 'Inter, sans-serif' },
  { name: 'Playfair Display', css: "'Playfair Display', serif" },
  { name: 'Arial', css: 'Arial, Helvetica, sans-serif' },
  { name: 'Calibri', css: 'Calibri, Carlito, sans-serif' },
  { name: 'Cambria', css: 'Cambria, Caladea, serif' },
  { name: 'Georgia', css: 'Georgia, serif' },
  { name: 'Times New Roman', css: "'Times New Roman', Times, serif" },
  { name: 'Verdana', css: 'Verdana, Geneva, sans-serif' },
  { name: 'Courier New', css: "'Courier New', Courier, monospace" },
  { name: 'IBM Plex Mono', css: "'IBM Plex Mono', monospace" },
];
export const fontCss = (name: string) => FONTS.find(f => f.name === name)?.css ?? 'Inter, sans-serif';
export const firstFont = (css: string) => css.split(',')[0].replace(/['"]/g, '').trim();
export const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];

export const pageOf = (p?: Partial<PageSetup>): PageSetup => ({ ...DEFAULT_PAGE, ...(p || {}) });
export function dims(pg: PageSetup): [number, number] {
  const [w, h] = PAGE_CM[pg.size]; return pg.landscape ? [h, w] : [w, h];
}
/** CSS string escape for use inside @page content: "...". */
export const cssStr = (t: string) => '"' + t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"';
export function printCss(pg: PageSetup) {
  const [w, h] = dims(pg);
  return `@page { size: ${w}cm ${h}cm; margin: ${pg.top}cm ${pg.right}cm ${pg.bottom}cm ${pg.left}cm;`
    + (pg.header.trim() ? ` @top-center { content: ${cssStr(pg.header)}; font: 10pt ${fontCss(pg.font)}; color: #555; }` : '')
    + (pg.footer.trim() || pg.numbers
      ? ` @bottom-center { content: ${pg.footer.trim() ? cssStr(pg.footer) : '""'}${pg.numbers ? ` ${pg.footer.trim() ? '"  ·  Page " ' : '"Page " '}counter(page)` : ''}; font: 10pt ${fontCss(pg.font)}; color: #555; }` : '')
    + ' }';
}
