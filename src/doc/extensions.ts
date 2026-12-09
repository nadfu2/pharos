import { Extension, Node, mergeAttributes } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

/* ---------- paragraph formatting: spacing, indents ---------- */
export interface ParaAttrs { lineHeight: string | null; spaceBefore: number | null; spaceAfter: number | null; firstLine: number | null; indentLeft: number | null; indentRight: number | null }
declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paraFormat: { setParaFormat: (a: Partial<ParaAttrs>) => ReturnType };
    pageBreak: { setPageBreak: () => ReturnType };
    imageFormat: { setImageFormat: (a: { width?: string | null; align?: 'left' | 'center' | 'right' }) => ReturnType };
    search: { setSearch: (term: string, caseSensitive: boolean) => ReturnType; searchStep: (dir: 1 | -1) => ReturnType; replaceCurrent: (r: string) => ReturnType; replaceAll: (r: string) => ReturnType };
  }
}
const num = (v: string | null | undefined, unit: RegExp) => { if (!v) return null; const n = parseFloat(v.replace(unit, '')); return Number.isFinite(n) ? n : null; };
export const ParaFormat = Extension.create({
  name: 'paraFormat',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        lineHeight: { default: null, parseHTML: (el: HTMLElement) => el.style.lineHeight || null, renderHTML: (a: any) => a.lineHeight ? { style: `line-height:${a.lineHeight}` } : {} },
        spaceBefore: { default: null, parseHTML: (el: HTMLElement) => num(el.style.marginTop, /pt$/), renderHTML: (a: any) => a.spaceBefore != null ? { style: `margin-top:${a.spaceBefore}pt` } : {} },
        spaceAfter: { default: null, parseHTML: (el: HTMLElement) => num(el.style.marginBottom, /pt$/), renderHTML: (a: any) => a.spaceAfter != null ? { style: `margin-bottom:${a.spaceAfter}pt` } : {} },
        firstLine: { default: null, parseHTML: (el: HTMLElement) => num(el.style.textIndent, /cm$/), renderHTML: (a: any) => a.firstLine != null ? { style: `text-indent:${a.firstLine}cm` } : {} },
        indentLeft: { default: null, parseHTML: (el: HTMLElement) => num(el.style.marginLeft, /cm$/), renderHTML: (a: any) => a.indentLeft ? { style: `margin-left:${a.indentLeft}cm` } : {} },
        indentRight: { default: null, parseHTML: (el: HTMLElement) => num(el.style.marginRight, /cm$/), renderHTML: (a: any) => a.indentRight ? { style: `margin-right:${a.indentRight}cm` } : {} },
      },
    }];
  },
  addCommands() {
    return {
      setParaFormat: (attrs) => ({ state, tr, dispatch }) => {
        const { from, to } = state.selection;
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (node.type.name === 'paragraph' || node.type.name === 'heading') tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
        });
        if (dispatch) dispatch(tr);
        return true;
      },
    };
  },
});

/* ---------- manual page break ---------- */
export const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true,
  parseHTML() { return [{ tag: 'div[data-page-break]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-page-break': '', class: 'page-break' }), ['span', {}, 'Page break']]; },
  addCommands() { return { setPageBreak: () => ({ chain }) => chain().insertContent([{ type: 'pageBreak' }, { type: 'paragraph' }]).run() }; },
});

/* ---------- image with width and alignment ---------- */
export const ImageX = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: (el: HTMLElement) => el.style.width || el.getAttribute('width') || null, renderHTML: (a: any) => a.width ? { style: `width:${a.width}` } : {} },
      align: { default: 'left', parseHTML: (el: HTMLElement) => el.getAttribute('data-align') || 'left', renderHTML: (a: any) => ({ 'data-align': a.align }) },
    };
  },
  addCommands() {
    return {
      ...this.parent?.(),
      setImageFormat: (a) => ({ commands }) => commands.updateAttributes('image', a),
    };
  },
});

/* ---------- find & replace ---------- */
export interface Match { from: number; to: number }
export function findAll(doc: PMNode, term: string, cs: boolean): Match[] {
  const out: Match[] = []; if (!term) return out;
  const needle = cs ? term : term.toLowerCase();
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = ''; const map: { at: number; pos: number; len: number }[] = [];
    node.forEach((child, off) => {
      const p = pos + 1 + off;
      if (child.isText) { map.push({ at: text.length, pos: p, len: child.text!.length }); text += child.text; }
      else { map.push({ at: text.length, pos: p, len: 1 }); text += '￼'; }
    });
    const hay = cs ? text : text.toLowerCase();
    const startPos = (i: number) => { for (const m of map) if (i >= m.at && i < m.at + m.len) return m.pos + (i - m.at); return -1; };
    const endPos = (j: number) => { for (const m of map) if (j > m.at && j <= m.at + m.len) return m.pos + (j - m.at); return -1; };
    let i = 0;
    while ((i = hay.indexOf(needle, i)) !== -1) {
      const j = i + needle.length;
      const a = startPos(i), b = endPos(j);
      if (a >= 0 && b > a) out.push({ from: a, to: b });
      i = j;
    }
    return false;
  });
  return out;
}
const searchKey = new PluginKey('pharos-search');
export const Search = Extension.create({
  name: 'search',
  addStorage() { return { term: '', cs: false, idx: 0, count: 0 }; },
  addProseMirrorPlugins() {
    const ext = this;
    return [new Plugin({
      key: searchKey,
      props: {
        decorations(state: EditorState) {
          const { term, cs, idx } = ext.storage;
          if (!term) { ext.storage.count = 0; return DecorationSet.empty; }
          const ms = findAll(state.doc, term, cs);
          ext.storage.count = ms.length;
          return DecorationSet.create(state.doc, ms.map((m, i) => Decoration.inline(m.from, m.to, { class: i === idx ? 'srch cur' : 'srch' })));
        },
      },
    })];
  },
  addCommands() {
    const ext = this;
    const poke = (tr: any) => tr.setMeta(searchKey, Date.now());
    return {
      setSearch: (term, cs) => ({ tr, dispatch }) => { ext.storage.term = term; ext.storage.cs = cs; ext.storage.idx = 0; if (dispatch) dispatch(poke(tr)); return true; },
      searchStep: (dir) => ({ state, tr, dispatch }) => {
        const ms = findAll(state.doc, ext.storage.term, ext.storage.cs); if (!ms.length) return false;
        ext.storage.idx = (ext.storage.idx + dir + ms.length) % ms.length;
        const m = ms[ext.storage.idx];
        if (dispatch) dispatch(poke(tr).setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView());
        return true;
      },
      replaceCurrent: (r) => ({ state, tr, dispatch }) => {
        const ms = findAll(state.doc, ext.storage.term, ext.storage.cs); if (!ms.length) return false;
        const m = ms[Math.min(ext.storage.idx, ms.length - 1)];
        if (dispatch) dispatch(poke(tr.insertText(r, m.from, m.to)));
        return true;
      },
      replaceAll: (r) => ({ state, tr, dispatch }) => {
        const ms = findAll(state.doc, ext.storage.term, ext.storage.cs); if (!ms.length) return false;
        for (let i = ms.length - 1; i >= 0; i--) tr.insertText(r, ms[i].from, ms[i].to);
        ext.storage.idx = 0;
        if (dispatch) dispatch(poke(tr));
        return true;
      },
    };
  },
});
