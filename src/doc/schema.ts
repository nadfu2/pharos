// The document editor's extensions in one place, so the editor and the code that
// seeds shared documents agree on the schema.
import { Mark, mergeAttributes, type Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import Typography from '@tiptap/extension-typography';
import { ImageX, ParaFormat, PageBreak, Search } from './extensions';

const cellBg = { backgroundColor: { default: null, parseHTML: (el: HTMLElement) => el.style.backgroundColor || el.getAttribute('data-bg') || null, renderHTML: (a: any) => a.backgroundColor ? { 'data-bg': a.backgroundColor, style: `background-color:${a.backgroundColor}` } : {} } };
const TableCellX = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellBg }; } });
const TableHeaderX = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellBg }; } });

/** Highlights the text a comment is about. The comment itself lives in the shared project. */
export const CommentMark = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes() { return { cid: { default: null, parseHTML: el => el.getAttribute('data-cid'), renderHTML: a => (a.cid ? { 'data-cid': a.cid } : {}) } }; },
  parseHTML() { return [{ tag: 'span[data-cid]' }]; },
  renderHTML({ HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes, { class: 'cmt' }), 0]; },
});

/** `collab` turns off the built-in undo history, because the shared document keeps its own. */
export function docExtensions(opts: { collab?: boolean } = {}): Extensions {
  return [
    StarterKit.configure({
      link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
      ...(opts.collab ? { undoRedo: false as const } : {}),
    }),
    TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Subscript, Superscript,
    Table.configure({ resizable: true }), TableRow, TableHeaderX, TableCellX,
    TaskList, TaskItem.configure({ nested: true }),
    ImageX.configure({ allowBase64: true }),
    ParaFormat, PageBreak, Search, Typography, CommentMark,
  ];
}
