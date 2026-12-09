import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { uid, useProject, type Doc } from '../store';
import { Modal, download } from '../ui';
import { toDocx, toMarkdown } from '../lib/exporters';

export default function DocPage() {
  const { pid, docId } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const nav = useNavigate();
  if (!p) return null;
  const doc = p.docs.find(d => d.id === docId) || p.docs[0];
  const create = () => {
    const id = uid();
    updateProject((x, s) => { x.docs.push({ id, title: 'Untitled document', html: '<p></p>', updated: Date.now() }); log(s, `New doc in ${x.name}`, x.id); });
    nav(`/p/${p.id}/doc/${id}`);
  };
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="chips">
        {p.docs.map(d => (
          <button key={d.id} className={`ob ${doc?.id === d.id ? 'on' : ''}`} style={{ textTransform: 'none', letterSpacing: 0 }} onClick={() => nav(`/p/${p.id}/doc/${d.id}`)}>{d.title || 'Untitled'}</button>
        ))}
        <button className="ghost" onClick={create}>+ New doc</button>
      </div>
      {!doc ? <div className="empty">No documents yet.</div> : <DocEditor key={doc.id} doc={doc} />}
    </div>
  );
}

function DocEditor({ doc }: { doc: Doc }) {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const nav = useNavigate();
  const [title, setTitle] = useState(doc.title);
  const [codeOpen, setCodeOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const timer = useRef<number | undefined>(undefined);

  const save = (html: string) => {
    setSaved(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      updateProject(x => { const d = x.docs.find(y => y.id === doc.id); if (d) { d.html = html; d.updated = Date.now(); } });
      setSaved(true);
    }, 400);
  };
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } })],
    content: doc.html,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor }) => save(editor.getHTML()),
  });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!editor || !p) return null;

  const words = editor.getText().trim().split(/\s+/).filter(Boolean).length;
  const name = (title || 'document').replace(/[^\w\- ]+/g, '').trim() || 'document';
  const exportAs = async (kind: 'pdf' | 'docx' | 'md') => {
    if (kind === 'pdf') { window.print(); return; }
    if (kind === 'md') { download(new Blob([`# ${title}\n\n${toMarkdown(editor.getHTML())}\n`], { type: 'text/markdown' }), `${name}.md`); return; }
    download(await toDocx(editor.getJSON() as any), `${name}.docx`);
  };

  return (
    <div className="col" style={{ gap: 0 }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <input className="inline pf grow" style={{ fontSize: 24, maxWidth: 520 }} value={title} aria-label="Document title"
          onChange={e => { setTitle(e.target.value); updateProject(x => { const d = x.docs.find(y => y.id === doc.id); if (d) d.title = e.target.value; }); }} />
        <div className="row">
          <span className="mono">Save as</span>
          <button className="ob" onClick={() => exportAs('pdf')}>PDF</button>
          <button className="ob" onClick={() => exportAs('docx')}>Word</button>
          <button className="ob" onClick={() => exportAs('md')}>Markdown</button>
          <button className="x" aria-label="Delete document" onClick={() => {
            if (confirm(`Delete “${title}”?`)) { updateProject(x => { x.docs = x.docs.filter(y => y.id !== doc.id); }); nav(`/p/${p.id}/doc`); }
          }}>×</button>
        </div>
      </div>
      <Ribbon editor={editor} onCode={() => setCodeOpen(true)} />
      <div className="desk">
        <div className="page"><EditorContent editor={editor} /></div>
      </div>
      <div className="statusbar mono" style={{ fontSize: 12 }}>
        <span>{words} words</span><span>{saved ? 'Saved on this device' : 'Saving…'}</span>
      </div>
      {codeOpen && <InsertCode editor={editor} onClose={() => setCodeOpen(false)} sources={[
        ...p.snippets.map(s => ({ label: s.name, code: s.code, lang: s.lang })),
        ...p.minis.filter(m => m.code).map(m => ({ label: `Mini: ${m.title}`, code: m.code!, lang: 'python' })),
      ]} />}
    </div>
  );
}

function Ribbon({ editor, onCode }: { editor: Editor; onCode: () => void }) {
  const c = () => editor.chain().focus();
  const B = ({ on, label, title, run }: { on?: boolean; label: string; title: string; run: () => void }) =>
    <button className={on ? 'on' : ''} title={title} aria-label={title} aria-pressed={on} onMouseDown={e => e.preventDefault()} onClick={run}>{label}</button>;
  const style = editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p';
  return (
    <div className="ribbon" role="toolbar" aria-label="Formatting">
      <B label="↶" title="Undo" run={() => c().undo().run()} />
      <B label="↷" title="Redo" run={() => c().redo().run()} />
      <span className="sep" />
      <select className="field" style={{ width: 140, minHeight: 34 }} value={style} aria-label="Text style" onChange={e => {
        const v = e.target.value;
        if (v === 'p') c().setParagraph().run(); else c().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run();
      }}>
        <option value="p">Normal</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option>
      </select>
      <span className="sep" />
      <B on={editor.isActive('bold')} label="B" title="Bold" run={() => c().toggleBold().run()} />
      <B on={editor.isActive('italic')} label="I" title="Italic" run={() => c().toggleItalic().run()} />
      <B on={editor.isActive('underline')} label="U" title="Underline" run={() => c().toggleUnderline().run()} />
      <B on={editor.isActive('strike')} label="S̶" title="Strikethrough" run={() => c().toggleStrike().run()} />
      <span className="sep" />
      <B on={editor.isActive('bulletList')} label="• List" title="Bullet list" run={() => c().toggleBulletList().run()} />
      <B on={editor.isActive('orderedList')} label="1. List" title="Numbered list" run={() => c().toggleOrderedList().run()} />
      <B on={editor.isActive('blockquote')} label="❝" title="Quote" run={() => c().toggleBlockquote().run()} />
      <B label="―" title="Divider" run={() => c().setHorizontalRule().run()} />
      <span className="sep" />
      <button onMouseDown={e => e.preventDefault()} onClick={onCode} className="mono" style={{ fontSize: 12 }}>Insert → Code</button>
    </div>
  );
}

function InsertCode({ editor, sources, onClose }: { editor: Editor; sources: { label: string; code: string; lang: string }[]; onClose: () => void }) {
  const [paste, setPaste] = useState('');
  const insert = (code: string, lang: string) => {
    if (!code.trim()) return;
    editor.chain().focus().insertContent([{ type: 'codeBlock', attrs: { language: lang }, content: [{ type: 'text', text: code.replace(/\n+$/, '') }] }, { type: 'paragraph' }]).run();
    onClose();
  };
  return (
    <Modal title="Insert code" onClose={onClose}>
      <span className="mono">From this project</span>
      {sources.length === 0 && <span className="muted">No code files yet. Add some in the Code tab.</span>}
      {sources.map((s, i) => (
        <button key={i} className="list-item" style={{ border: '1.5px solid #CFC6B5' }} onClick={() => insert(s.code, s.lang)}>
          <span className="code grow">{s.label}</span><span className="mono muted" style={{ fontSize: 11 }}>{s.code.split('\n').length} lines</span>
        </button>
      ))}
      <span className="mono">Or paste code (e.g. from GitHub)</span>
      <textarea className="field code" rows={6} value={paste} onChange={e => setPaste(e.target.value)} />
      <button className="btn" disabled={!paste.trim()} onClick={() => insert(paste, 'python')}>Insert pasted code</button>
    </Modal>
  );
}
