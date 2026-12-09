import { useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { Modal } from '../ui';
import { type PageSetup } from '../store';
import { FONTS, SIZES, SIZE_LABEL, MARGIN_PRESETS, firstFont, fontCss } from './pageSetup';
import { shrinkImage } from './images';
import type { ParaAttrs } from './extensions';

type Tab = 'home' | 'insert' | 'layout' | 'review';
const SYMBOLS = ['©', '®', '™', '§', '¶', '°', '±', '×', '÷', '≈', '≠', '≤', '≥', '∞', '√', 'π', 'Ω', 'µ', 'α', 'β', 'γ', 'Δ', 'Σ', '→', '←', '↑', '↓', '↔', '•', '–', '—', '…', '€', '£', '¥', '¢', '✓', '✗', '★', '½', '¼', '¾', '²', '³', 'é', 'è', 'ü', 'ö', 'ñ', 'ç'];

export default function Ribbon({ editor, page, setPage, onCode, findOpen, setFindOpen, zoom, setZoom, spell, setSpell, notify }: {
  editor: Editor; page: PageSetup; setPage: (p: Partial<PageSetup>) => void; onCode: () => void;
  findOpen: boolean; setFindOpen: (b: boolean) => void; zoom: number; setZoom: (z: number) => void;
  spell: boolean; setSpell: (b: boolean) => void; notify: (m: string) => void;
}) {
  const [tab, setTab] = useState<Tab>('home');
  const [dlg, setDlg] = useState<null | 'link' | 'para' | 'table' | 'imgurl' | 'symbols'>(null);
  const c = () => editor.chain().focus();
  const B = ({ on, label, title, run, disabled, wide }: { on?: boolean; label: ReactNode; title: string; run: () => void; disabled?: boolean; wide?: boolean }) =>
    <button className={on ? 'on' : ''} title={title} aria-label={title} aria-pressed={on} disabled={disabled} style={wide ? { fontSize: 12 } : undefined} onMouseDown={e => e.preventDefault()} onClick={run}>{label}</button>;
  const Sep = () => <span className="sep" />;

  const tsAttrs = editor.getAttributes('textStyle');
  const para = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph');
  const curSize = tsAttrs.fontSize ? parseFloat(tsAttrs.fontSize) : page.fontSize;
  const curFont = tsAttrs.fontFamily ? firstFont(tsAttrs.fontFamily) : '';
  const style = [1, 2, 3, 4].find(l => editor.isActive('heading', { level: l }));
  const inTable = editor.isActive('table');
  const inImage = editor.isActive('image');
  const imgAttrs = editor.getAttributes('image');
  const inList = editor.isActive('listItem') || editor.isActive('taskItem');

  const stepSize = (d: 1 | -1) => {
    const i = SIZES.findIndex(s => s >= curSize);
    const next = d === 1 ? SIZES[Math.min(SIZES.length - 1, (SIZES[i] === curSize ? i + 1 : i))] : SIZES[Math.max(0, i - 1)];
    c().setFontSize(`${next}pt`).run();
  };
  const indent = (d: 1 | -1) => {
    if (editor.isActive('taskItem')) { d === 1 ? c().sinkListItem('taskItem').run() : c().liftListItem('taskItem').run(); return; }
    if (editor.isActive('listItem')) { d === 1 ? c().sinkListItem('listItem').run() : c().liftListItem('listItem').run(); return; }
    const cur = Number(para.indentLeft || 0);
    c().setParaFormat({ indentLeft: Math.max(0, Math.round((cur + d * 1.27) * 100) / 100) }).run();
  };
  const clear = () => c().unsetAllMarks().setParaFormat({ lineHeight: null, spaceBefore: null, spaceAfter: null, firstLine: null, indentLeft: null, indentRight: null }).setTextAlign('left').run();
  const changeCase = (kind: 'upper' | 'lower' | 'title') => {
    const { state, view } = editor; const { from, to } = state.selection; if (from === to) return;
    const tr = state.tr; const edits: { a: number; b: number; t: string; marks: readonly any[] }[] = [];
    state.doc.nodesBetween(from, to, (n, pos) => {
      if (!n.isText) return;
      const a = Math.max(from, pos), b = Math.min(to, pos + n.nodeSize);
      const s = n.text!.slice(a - pos, b - pos);
      const t = kind === 'upper' ? s.toUpperCase() : kind === 'lower' ? s.toLowerCase() : s.toLowerCase().replace(/(^|[\s\-(])(\p{L})/gu, (_m, p, ch) => p + ch.toUpperCase());
      edits.push({ a, b, t, marks: n.marks });
    });
    edits.reverse().forEach(e => tr.replaceWith(e.a, e.b, state.schema.text(e.t, e.marks as any)));
    view.dispatch(tr); view.focus();
  };

  const pickImage = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      try { const { src, bytes } = await shrinkImage(f); c().setImage({ src, alt: f.name.replace(/\.[^.]+$/, '') }).run(); notify(`Image added (${Math.max(1, Math.round(bytes / 1024))} KB after shrinking)`); }
      catch (e) { notify((e as Error).message); }
    };
    inp.click();
  };
  const insertToc = () => {
    const heads: { level: number; text: string }[] = [];
    editor.state.doc.descendants(n => { if (n.type.name === 'heading' && n.textContent.trim()) heads.push({ level: n.attrs.level, text: n.textContent.trim() }); });
    if (!heads.length) { notify('Add some headings first, then insert contents.'); return; }
    c().insertContent([
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Contents' }] },
      ...heads.map(h => ({ type: 'paragraph', attrs: { indentLeft: (h.level - 1) * 0.8 }, content: [{ type: 'text', text: h.text }] })),
      { type: 'paragraph' },
    ]).run();
    notify('Contents inserted. It is a snapshot, so insert it again after you change headings.');
  };

  const text = editor.getText(); const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="ribbonwrap">
      <div className="rtabs" role="tablist" aria-label="Ribbon">
        {(['home', 'insert', 'layout', 'review'] as Tab[]).map(t => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
        {inTable && <button role="tab" aria-selected={tab as string === 'table'} className="ctx" onClick={() => setTab('home')} tabIndex={-1} aria-hidden="true" style={{ display: 'none' }} />}
      </div>
      <div className="ribbon" role="toolbar" aria-label={`${tab} tools`}>
        {tab === 'home' && <>
          <B label="↶" title="Undo (Ctrl+Z)" run={() => c().undo().run()} disabled={!editor.can().undo()} />
          <B label="↷" title="Redo (Ctrl+Y)" run={() => c().redo().run()} disabled={!editor.can().redo()} />
          <Sep />
          <select className="field" style={{ width: 132, minHeight: 34 }} value={style ? `h${style}` : 'p'} aria-label="Text style" onChange={e => { const v = e.target.value; if (v === 'p') c().setParagraph().run(); else c().setHeading({ level: Number(v[1]) as 1 | 2 | 3 | 4 }).run(); }}>
            <option value="p">Normal</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="h4">Heading 4</option>
          </select>
          <select className="field" style={{ width: 168, minHeight: 34 }} value={curFont} aria-label="Font" onChange={e => { const v = e.target.value; if (!v) c().unsetFontFamily().run(); else c().setFontFamily(fontCss(v)).run(); }}>
            <option value="">{page.font} (default)</option>
            {FONTS.map(f => <option key={f.name} value={f.name} style={{ fontFamily: f.css }}>{f.name}</option>)}
          </select>
          <B label="A−" title="Smaller text" run={() => stepSize(-1)} wide />
          <select className="field" style={{ width: 74, minHeight: 34 }} value={String(curSize)} aria-label="Font size (pt)" onChange={e => c().setFontSize(`${e.target.value}pt`).run()}>
            {[...new Set([...SIZES, curSize])].sort((a, b) => a - b).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <B label="A+" title="Larger text" run={() => stepSize(1)} wide />
          <Sep />
          <B on={editor.isActive('bold')} label={<b>B</b>} title="Bold (Ctrl+B)" run={() => c().toggleBold().run()} />
          <B on={editor.isActive('italic')} label={<i>I</i>} title="Italic (Ctrl+I)" run={() => c().toggleItalic().run()} />
          <B on={editor.isActive('underline')} label={<u>U</u>} title="Underline (Ctrl+U)" run={() => c().toggleUnderline().run()} />
          <B on={editor.isActive('strike')} label={<s>S</s>} title="Strikethrough" run={() => c().toggleStrike().run()} />
          <B on={editor.isActive('subscript')} label={<span>x<sub>2</sub></span>} title="Subscript" run={() => c().toggleSubscript().run()} />
          <B on={editor.isActive('superscript')} label={<span>x<sup>2</sup></span>} title="Superscript" run={() => c().toggleSuperscript().run()} />
          <label className="swatch" title="Text colour"><span style={{ borderBottomColor: tsAttrs.color || '#1E1D1B' }}>A</span>
            <input type="color" aria-label="Text colour" value={/^#[0-9a-f]{6}$/i.test(tsAttrs.color || '') ? tsAttrs.color : '#1E1D1B'} onChange={e => c().setColor(e.target.value).run()} /></label>
          <label className="swatch" title="Highlight colour"><span style={{ borderBottomColor: editor.getAttributes('highlight').color || '#FFE066', background: '#FFF6C9' }}>ab</span>
            <input type="color" aria-label="Highlight colour" value={editor.getAttributes('highlight').color || '#FFE066'} onChange={e => c().setHighlight({ color: e.target.value }).run()} /></label>
          <B label="⌫" title="Remove highlight" run={() => c().unsetHighlight().run()} />
          <B label="Aa" title="Clear all formatting" run={clear} wide />
          <select className="field" style={{ width: 98, minHeight: 34 }} value="" aria-label="Change case" onChange={e => { if (e.target.value) changeCase(e.target.value as any); e.target.value = ''; }}>
            <option value="">Case…</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="title">Title Case</option>
          </select>
          <Sep />
          <B on={editor.isActive({ textAlign: 'left' })} label="⇤" title="Align left (Ctrl+Shift+L)" run={() => c().setTextAlign('left').run()} />
          <B on={editor.isActive({ textAlign: 'center' })} label="↔" title="Centre (Ctrl+Shift+E)" run={() => c().setTextAlign('center').run()} />
          <B on={editor.isActive({ textAlign: 'right' })} label="⇥" title="Align right (Ctrl+Shift+R)" run={() => c().setTextAlign('right').run()} />
          <B on={editor.isActive({ textAlign: 'justify' })} label="☰" title="Justify (Ctrl+Shift+J)" run={() => c().setTextAlign('justify').run()} />
          <select className="field" style={{ width: 104, minHeight: 34 }} value={para.lineHeight || ''} aria-label="Line spacing" onChange={e => c().setParaFormat({ lineHeight: e.target.value || null }).run()}>
            <option value="">Spacing</option>{['1', '1.15', '1.5', '2', '2.5', '3'].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <B label="⇠" title="Decrease indent" run={() => indent(-1)} />
          <B label="⇢" title="Increase indent" run={() => indent(1)} />
          <B label="¶…" title="Paragraph spacing and indents" run={() => setDlg('para')} wide />
          <Sep />
          <B on={editor.isActive('bulletList')} label="• List" title="Bullet list" run={() => c().toggleBulletList().run()} wide />
          <B on={editor.isActive('orderedList')} label="1. List" title="Numbered list" run={() => c().toggleOrderedList().run()} wide />
          <B on={editor.isActive('taskList')} label="☑ List" title="Checklist" run={() => c().toggleTaskList().run()} wide />
          <B on={editor.isActive('blockquote')} label="❝" title="Quote" run={() => c().toggleBlockquote().run()} />
        </>}

        {tab === 'insert' && <>
          <B label="▦ Table" title="Insert table" run={() => setDlg('table')} wide />
          <B label="🖼 Picture" title="Insert picture from your device" run={pickImage} wide />
          <B label="Picture URL" title="Insert picture from a web address" run={() => setDlg('imgurl')} wide />
          <B on={editor.isActive('link')} label="🔗 Link" title="Insert or edit link (Ctrl+K)" run={() => setDlg('link')} wide />
          <Sep />
          <B label="Page break" title="Start a new page here" run={() => c().setPageBreak().run()} wide />
          <B label="― Line" title="Horizontal line" run={() => c().setHorizontalRule().run()} wide />
          <B label="Contents" title="Insert a contents list from your headings" run={insertToc} wide />
          <B label="Date" title="Insert today's date" run={() => c().insertContent(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })).run()} wide />
          <B label="Ω Symbol" title="Insert symbol" run={() => setDlg('symbols')} wide />
          <Sep />
          <B on={editor.isActive('codeBlock')} label="Code block" title="Code block" run={() => c().toggleCodeBlock().run()} wide />
          <B on={editor.isActive('code')} label="Inline code" title="Inline code" run={() => c().toggleCode().run()} wide />
          <B label="From project code" title="Insert code from this project" run={onCode} wide />
        </>}

        {tab === 'layout' && <>
          <label className="rl">Margins
            <select className="field" style={{ width: 150, minHeight: 34 }} value={MARGIN_PRESETS.find(m => m.v[0] === page.top && m.v[1] === page.right && m.v[2] === page.bottom && m.v[3] === page.left)?.name ?? 'custom'} onChange={e => { const m = MARGIN_PRESETS.find(x => x.name === e.target.value); if (m) setPage({ top: m.v[0], right: m.v[1], bottom: m.v[2], left: m.v[3] }); }}>
              {MARGIN_PRESETS.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}<option value="custom" disabled>Custom</option>
            </select></label>
          {(['top', 'bottom', 'left', 'right'] as const).map(k => (
            <label key={k} className="rl">{k[0].toUpperCase() + k.slice(1)} (cm)
              <input className="field" type="number" step="0.1" min="0" max="10" style={{ width: 74, minHeight: 34 }} value={page[k]} onChange={e => { const v = parseFloat(e.target.value); if (Number.isFinite(v) && v >= 0 && v <= 10) setPage({ [k]: Math.round(v * 100) / 100 }); }} /></label>
          ))}
          <Sep />
          <label className="rl">Size
            <select className="field" style={{ width: 160, minHeight: 34 }} value={page.size} onChange={e => setPage({ size: e.target.value as PageSetup['size'] })}>
              {(Object.keys(SIZE_LABEL) as PageSetup['size'][]).map(k => <option key={k} value={k}>{SIZE_LABEL[k]}</option>)}</select></label>
          <label className="rl">Orientation
            <select className="field" style={{ width: 112, minHeight: 34 }} value={page.landscape ? 'l' : 'p'} onChange={e => setPage({ landscape: e.target.value === 'l' })}>
              <option value="p">Portrait</option><option value="l">Landscape</option></select></label>
          <label className="rl">Columns
            <select className="field" style={{ width: 70, minHeight: 34 }} value={page.cols} onChange={e => setPage({ cols: Number(e.target.value) })}>
              <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
          <Sep />
          <label className="rl">Default font
            <select className="field" style={{ width: 140, minHeight: 34 }} value={page.font} onChange={e => setPage({ font: e.target.value })}>{FONTS.map(f => <option key={f.name}>{f.name}</option>)}</select></label>
          <label className="rl">Size (pt)
            <select className="field" style={{ width: 70, minHeight: 34 }} value={page.fontSize} onChange={e => setPage({ fontSize: Number(e.target.value) })}>{SIZES.filter(s => s <= 24).map(s => <option key={s}>{s}</option>)}</select></label>
          <Sep />
          <label className="rl">Header
            <input className="field" style={{ width: 170, minHeight: 34 }} maxLength={90} placeholder="Shown on every page" value={page.header} onChange={e => setPage({ header: e.target.value })} /></label>
          <label className="rl">Footer
            <input className="field" style={{ width: 170, minHeight: 34 }} maxLength={90} placeholder="Shown on every page" value={page.footer} onChange={e => setPage({ footer: e.target.value })} /></label>
          <label className="rl" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={page.numbers} onChange={e => setPage({ numbers: e.target.checked })} /> Page numbers</label>
        </>}

        {tab === 'review' && <>
          <B on={findOpen} label="🔍 Find & replace" title="Find and replace (Ctrl+F)" run={() => setFindOpen(!findOpen)} wide />
          <B on={spell} label="Spellcheck" title="Underline misspelt words (uses your browser)" run={() => setSpell(!spell)} wide />
          <Sep />
          <span className="mono" style={{ fontSize: 12 }}>{words} words · {text.length} characters · {text.replace(/\s/g, '').length} without spaces · about {Math.max(1, Math.round(words / 230))} min read</span>
          <Sep />
          <label className="rl" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>Zoom
            <input type="range" min={50} max={200} step={10} value={Math.round(zoom * 100)} aria-label="Zoom" onChange={e => setZoom(Number(e.target.value) / 100)} /> {Math.round(zoom * 100)}%</label>
        </>}
      </div>

      {(inTable || inImage) && (
        <div className="ribbon ctxbar" role="toolbar" aria-label={inTable ? 'Table tools' : 'Picture tools'}>
          <span className="mono ctxlabel">{inTable ? 'Table' : 'Picture'}</span>
          {inTable && <>
            <B label="+ Row above" title="Insert row above" run={() => c().addRowBefore().run()} wide />
            <B label="+ Row below" title="Insert row below" run={() => c().addRowAfter().run()} wide />
            <B label="+ Col left" title="Insert column left" run={() => c().addColumnBefore().run()} wide />
            <B label="+ Col right" title="Insert column right" run={() => c().addColumnAfter().run()} wide />
            <B label="− Row" title="Delete row" run={() => c().deleteRow().run()} wide />
            <B label="− Col" title="Delete column" run={() => c().deleteColumn().run()} wide />
            <B label="Merge" title="Merge selected cells" run={() => c().mergeCells().run()} disabled={!editor.can().mergeCells()} wide />
            <B label="Split" title="Split cell" run={() => c().splitCell().run()} disabled={!editor.can().splitCell()} wide />
            <B label="Header row" title="Toggle header row" run={() => c().toggleHeaderRow().run()} wide />
            <label className="swatch" title="Cell shading"><span style={{ borderBottomColor: editor.getAttributes('tableCell').backgroundColor || '#E6E0D2' }}>▨</span>
              <input type="color" aria-label="Cell shading" value={editor.getAttributes('tableCell').backgroundColor || '#E6E0D2'} onChange={e => c().setCellAttribute('backgroundColor', e.target.value).run()} /></label>
            <B label="Delete table" title="Delete table" run={() => c().deleteTable().run()} wide />
          </>}
          {inImage && <>
            {['25%', '50%', '75%', '100%'].map(w => <B key={w} on={imgAttrs.width === w} label={w} title={`Picture width ${w}`} run={() => c().setImageFormat({ width: w }).run()} wide />)}
            <B on={!imgAttrs.width} label="Original" title="Original size" run={() => c().setImageFormat({ width: null }).run()} wide />
            <Sep />
            <B on={imgAttrs.align === 'left'} label="Left" title="Picture left" run={() => c().setImageFormat({ align: 'left' }).run()} wide />
            <B on={imgAttrs.align === 'center'} label="Centre" title="Picture centre" run={() => c().setImageFormat({ align: 'center' }).run()} wide />
            <B on={imgAttrs.align === 'right'} label="Right" title="Picture right" run={() => c().setImageFormat({ align: 'right' }).run()} wide />
            <B label="Delete" title="Delete picture" run={() => c().deleteSelection().run()} wide />
          </>}
        </div>
      )}

      {dlg === 'link' && <LinkDialog editor={editor} onClose={() => setDlg(null)} />}
      {dlg === 'para' && <ParaDialog editor={editor} initial={para as Partial<ParaAttrs>} onClose={() => setDlg(null)} />}
      {dlg === 'table' && <TableDialog editor={editor} onClose={() => setDlg(null)} />}
      {dlg === 'imgurl' && <ImgUrlDialog editor={editor} onClose={() => setDlg(null)} />}
      {dlg === 'symbols' && (
        <Modal title="Insert symbol" onClose={() => setDlg(null)}>
          <div className="symgrid">{SYMBOLS.map(s => <button key={s} className="ob" style={{ textTransform: 'none', fontSize: 18, minHeight: 44, minWidth: 44 }} aria-label={`Insert ${s}`} onClick={() => { c().insertContent(s).run(); setDlg(null); }}>{s}</button>)}</div>
        </Modal>
      )}
      {inList && null}
    </div>
  );
}

function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [url, setUrl] = useState(editor.getAttributes('link').href || 'https://');
  const [err, setErr] = useState('');
  const apply = () => {
    const u = url.trim();
    if (!u) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose(); return; }
    let ok = false; try { const p = new URL(/^[a-z]+:/i.test(u) ? u : `https://${u}`); ok = ['http:', 'https:', 'mailto:'].includes(p.protocol); } catch { /* invalid */ }
    if (!ok) { setErr('Use a web address starting with http(s):// or a mailto: address.'); return; }
    const href = /^[a-z]+:/i.test(u) ? u : `https://${u}`;
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run(); onClose();
  };
  return (
    <Modal title="Link" onClose={onClose}>
      <label className="col" style={{ gap: 6 }}><span className="mono">Address</span><input className="field" autoFocus value={url} onChange={e => { setUrl(e.target.value); setErr(''); }} onKeyDown={e => { if (e.key === 'Enter') apply(); }} /></label>
      {err && <span role="alert" style={{ color: '#A9533C', fontWeight: 600 }}>{err}</span>}
      <div className="row"><button className="btn" onClick={apply}>{url.trim() ? 'Apply' : 'Remove link'}</button>{editor.isActive('link') && <button className="ob" onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose(); }}>Remove link</button>}</div>
    </Modal>
  );
}

function ParaDialog({ editor, initial, onClose }: { editor: Editor; initial: Partial<ParaAttrs>; onClose: () => void }) {
  const [v, setV] = useState({ lineHeight: initial.lineHeight || '', spaceBefore: String(initial.spaceBefore ?? ''), spaceAfter: String(initial.spaceAfter ?? ''), firstLine: String(initial.firstLine ?? ''), indentLeft: String(initial.indentLeft ?? ''), indentRight: String(initial.indentRight ?? '') });
  const n = (s: string, lo: number, hi: number) => { if (s.trim() === '') return null; const x = parseFloat(s); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; };
  const F = ({ k, label, lo, hi, step }: { k: keyof typeof v; label: string; lo: number; hi: number; step: number }) =>
    <label className="col" style={{ gap: 4 }}><span className="mono">{label}</span><input className="field" type="number" min={lo} max={hi} step={step} placeholder="Default" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></label>;
  return (
    <Modal title="Paragraph" onClose={onClose}>
      <div className="grid2">
        <label className="col" style={{ gap: 4 }}><span className="mono">Line spacing</span>
          <select className="field" value={v.lineHeight} onChange={e => setV({ ...v, lineHeight: e.target.value })}><option value="">Default</option>{['1', '1.15', '1.5', '2', '2.5', '3'].map(x => <option key={x}>{x}</option>)}</select></label>
        <span />
        <F k="spaceBefore" label="Space before (pt)" lo={0} hi={72} step={1} />
        <F k="spaceAfter" label="Space after (pt)" lo={0} hi={72} step={1} />
        <F k="indentLeft" label="Left indent (cm)" lo={0} hi={15} step={0.1} />
        <F k="indentRight" label="Right indent (cm)" lo={0} hi={15} step={0.1} />
        <F k="firstLine" label="First line (cm, negative = hanging)" lo={-5} hi={10} step={0.1} />
      </div>
      <div className="row"><button className="btn" onClick={() => {
        editor.chain().focus().setParaFormat({ lineHeight: v.lineHeight || null, spaceBefore: n(v.spaceBefore, 0, 72), spaceAfter: n(v.spaceAfter, 0, 72), firstLine: n(v.firstLine, -5, 10), indentLeft: n(v.indentLeft, 0, 15), indentRight: n(v.indentRight, 0, 15) }).run(); onClose();
      }}>Apply</button><button className="ob" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

function TableDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [rows, setRows] = useState(3), [cols, setCols] = useState(3), [head, setHead] = useState(true);
  return (
    <Modal title="Insert table" onClose={onClose}>
      <div className="grid2">
        <label className="col" style={{ gap: 4 }}><span className="mono">Rows</span><input className="field" type="number" min={1} max={30} value={rows} onChange={e => setRows(Math.min(30, Math.max(1, Number(e.target.value) || 1)))} /></label>
        <label className="col" style={{ gap: 4 }}><span className="mono">Columns</span><input className="field" type="number" min={1} max={10} value={cols} onChange={e => setCols(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} /></label>
      </div>
      <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={head} onChange={e => setHead(e.target.checked)} /> First row is a header</label>
      <button className="btn" onClick={() => { editor.chain().focus().insertTable({ rows, cols, withHeaderRow: head }).run(); onClose(); }}>Insert {rows} × {cols} table</button>
    </Modal>
  );
}

function ImgUrlDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [url, setUrl] = useState('https://'); const [err, setErr] = useState('');
  return (
    <Modal title="Picture from a web address" onClose={onClose}>
      <label className="col" style={{ gap: 6 }}><span className="mono">Image address</span><input className="field" autoFocus value={url} onChange={e => { setUrl(e.target.value); setErr(''); }} /></label>
      <span className="muted" style={{ fontSize: 14 }}>The picture stays hosted on that site, so it disappears here and in Word exports if the site removes it. Use “Picture” to embed a copy instead.</span>
      {err && <span role="alert" style={{ color: '#A9533C', fontWeight: 600 }}>{err}</span>}
      <button className="btn" onClick={() => { try { const u = new URL(url.trim()); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw 0; editor.chain().focus().setImage({ src: u.href }).run(); onClose(); } catch { setErr('Enter a full http(s):// address.'); } }}>Insert</button>
    </Modal>
  );
}
