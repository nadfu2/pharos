import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { docExtensions } from '../doc/schema';
import { fragmentName, getRoom, type Room } from '../shared/sync';
import { useAuth } from '../auth';
import CommentsPanel from '../shared/CommentsPanel';
import Ribbon from '../doc/Ribbon';
import Ruler from '../doc/Ruler';
import { dims, fontCss, pageOf, PX_PER_CM } from '../doc/pageSetup';
import { printDoc } from '../doc/print';

import { uid, useProject, type Doc, type PageSetup } from '../store';
import { Modal, download } from '../ui';
import { toDocx, toMarkdown } from '../lib/exporters';

export default function DocPage() {
  const { pid, docId } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const nav = useNavigate();
  const room = useRoom(p?.shared ? pid : undefined);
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
      {!doc ? <div className="empty">No documents yet.</div>
        : p.shared && !room ? <div className="empty">Connecting to the shared project…</div>
        : <DocEditor key={doc.id} doc={doc} room={room} />}
    </div>
  );
}

/** The live room for a shared project, once it has connected and synced (or after a short wait if offline). */
function useRoom(pid?: string): Room | undefined {
  const [room, setRoom] = useState<Room | undefined>();
  useEffect(() => {
    if (!pid) { setRoom(undefined); return; }
    let done = false; const t0 = Date.now();
    const tick = () => {
      const r = getRoom(pid);
      if (r && (r.provider.synced || Date.now() - t0 > 4000)) { done = true; setRoom(r); window.clearInterval(iv); }
    };
    const iv = window.setInterval(tick, 200); tick();
    return () => { if (!done) window.clearInterval(iv); };
  }, [pid]);
  return room;
}

const CARET_COLORS = ['#C9694E', '#6F705A', '#7A4E2B', '#8C95A6', '#D9A441', '#93A174'];

function DocEditor({ doc, room }: { doc: Doc; room?: Room }) {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const nav = useNavigate();
  const { user, profile } = useAuth();
  const myName = profile?.name || profile?.username || 'Me';
  const myColor = CARET_COLORS[Math.max(0, p?.shared?.members.findIndex(m => m.userId === user?.id) ?? 0) % CARET_COLORS.length];
  const [title, setTitle] = useState(doc.title);
  useEffect(() => { if (doc.title !== title && document.activeElement?.getAttribute('aria-label') !== 'Document title') setTitle(doc.title); }, [doc.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const clickComment = useRef<(cid: string) => void>(() => {});
  const [codeOpen, setCodeOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const [findOpen, setFindOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [spell, setSpell] = useState(true);
  const [toast, setToast] = useState('');
  const [pages, setPages] = useState(1);
  const timer = useRef<number | undefined>(undefined);
  const pageRef = useRef<HTMLDivElement>(null);
  const pg = pageOf(doc.page);
  const [w, h] = dims(pg);

  const notify = (m: string) => { setToast(m); window.setTimeout(() => setToast(t => (t === m ? '' : t)), 5000); };
  const save = (html: string) => {
    setSaved(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      updateProject(x => { const d = x.docs.find(y => y.id === doc.id); if (d) { d.html = html; d.updated = Date.now(); } });
      setSaved(true);
    }, 400);
  };
  const setPage = (patch: Partial<PageSetup>) => updateProject(x => { const d = x.docs.find(y => y.id === doc.id); if (d) d.page = { ...(d.page || {}), ...patch }; });
  const editor = useEditor({
    extensions: [
      ...docExtensions({ collab: !!room }),
      ...(room ? [
        Collaboration.configure({ document: room.doc, field: fragmentName(doc.id) }),
        CollaborationCaret.configure({ provider: room.provider, user: { name: myName, color: myColor } }),
      ] : []),
    ],
    content: room ? undefined : doc.html,
    shouldRerenderOnTransaction: true,
    editorProps: {
      handleClick: (view, pos) => {
        const mark = view.state.doc.resolve(pos).marks().find(m => m.type.name === 'comment');
        if (mark?.attrs.cid) clickComment.current(mark.attrs.cid as string);
        return false;
      },
      handleKeyDown: (_v, e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); setFindOpen(true); return true; }
        if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); document.querySelector<HTMLButtonElement>('[aria-label^="Insert or edit link"]')?.click(); return true; }
        return false;
      },
    },
    onUpdate: ({ editor }) => save(editor.getHTML()),
  }, [room?.doc]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const el = pageRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setPages(Math.max(1, Math.ceil((el.scrollHeight - 2) / (h * PX_PER_CM)))));
    ro.observe(el); return () => ro.disconnect();
  }, [h]);
  if (!editor || !p) return null;

  const text = editor.getText();
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const name = (title || 'document').replace(/[^\w\- ]+/g, '').trim() || 'document';
  const exportAs = async (kind: 'pdf' | 'docx' | 'md') => {
    if (kind === 'pdf') { await printDoc(editor.getHTML(), pg, title); return; }
    if (kind === 'md') { download(new Blob([`# ${title}\n\n${toMarkdown(editor.getHTML())}\n`], { type: 'text/markdown' }), `${name}.md`); return; }
    try { download(await toDocx(editor.getJSON() as any, pg), `${name}.docx`); } catch (e) { notify(`Word export failed: ${(e as Error).message}`); }
  };
  const vars = { '--ph': `${h}cm`, '--mt': `${pg.top}cm`, '--mb': `${pg.bottom}cm` } as React.CSSProperties;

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
      <Ribbon editor={editor} page={pg} setPage={setPage} onCode={() => setCodeOpen(true)} findOpen={findOpen} setFindOpen={setFindOpen} zoom={zoom} setZoom={setZoom} spell={spell} setSpell={setSpell} notify={notify} />
      {findOpen && <FindBar editor={editor} onClose={() => { editor.commands.setSearch('', false); setFindOpen(false); editor.commands.focus(); }} />}
      <div className={room ? 'deskrow' : undefined}>
      <div className="desk">
        <div style={{ zoom, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <Ruler width={w} left={pg.left} right={pg.right} zoom={zoom} onChange={(l, r) => setPage({ left: l, right: r })} />
          <div className="page" ref={pageRef} spellCheck={spell} style={{ ...vars, width: `${w}cm`, minHeight: `${h}cm`, padding: `${pg.top}cm ${pg.right}cm ${pg.bottom}cm ${pg.left}cm`, ['--df' as string]: fontCss(pg.font), ['--ds' as string]: `${pg.fontSize}pt`, ['--cols' as string]: pg.cols }}>
            {pg.header.trim() && <div className="pg-head">{pg.header}</div>}
            <EditorContent editor={editor} />
            {(pg.footer.trim() || pg.numbers) && <div className="pg-foot">{pg.footer}{pg.footer.trim() && pg.numbers ? '  ·  ' : ''}{pg.numbers ? 'Page 1' : ''}</div>}
          </div>
        </div>
      </div>
      {room && <CommentsPanel editor={editor} room={room} docId={doc.id} me={{ id: user?.id ?? '', name: myName, color: myColor }} registerClick={fn => { clickComment.current = fn; }} notify={notify} />}
      </div>
      <div className="statusbar mono" style={{ fontSize: 12 }}>
        <span>{words} words · about {pages} page{pages === 1 ? '' : 's'} · {pg.size.toUpperCase()} {pg.landscape ? 'landscape' : 'portrait'}</span>
        <span>{toast || (room ? 'Live with your team' : saved ? 'Saved on this device' : 'Saving…')}</span>
      </div>
      {codeOpen && <InsertCode editor={editor} onClose={() => setCodeOpen(false)} sources={[
        ...p.snippets.map(s => ({ label: s.name, code: s.code, lang: s.lang })),
        ...p.minis.filter(m => m.code).map(m => ({ label: `Mini: ${m.title}`, code: m.code!, lang: 'python' })),
      ]} />}
    </div>
  );
}

function FindBar({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [q, setQ] = useState(''); const [r, setR] = useState(''); const [cs, setCs] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const storage = (editor.storage as any).search as { count: number; idx: number };
  const run = (nq: string, ncs: boolean) => editor.commands.setSearch(nq, ncs);
  const count = storage.count;
  return (
    <div className="findbar row" role="search" aria-label="Find and replace">
      <input ref={ref} className="field" style={{ width: 200, minHeight: 36 }} placeholder="Find" aria-label="Find" value={q}
        onChange={e => { setQ(e.target.value); run(e.target.value, cs); }}
        onKeyDown={e => { if (e.key === 'Enter') { editor.commands.searchStep(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') onClose(); }} />
      <input className="field" style={{ width: 200, minHeight: 36 }} placeholder="Replace with" aria-label="Replace with" value={r} onChange={e => setR(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') onClose(); }} />
      <span className="mono" style={{ fontSize: 12, minWidth: 90 }} aria-live="polite">{q ? (count ? `${Math.min(storage.idx + 1, count)} of ${count}` : 'No matches') : ''}</span>
      <button className="ob" onClick={() => editor.commands.searchStep(-1)} disabled={!count} aria-label="Previous match">↑</button>
      <button className="ob" onClick={() => editor.commands.searchStep(1)} disabled={!count} aria-label="Next match">↓</button>
      <button className="ob" onClick={() => editor.commands.replaceCurrent(r)} disabled={!count}>Replace</button>
      <button className="ob" onClick={() => editor.commands.replaceAll(r)} disabled={!count}>Replace all</button>
      <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="checkbox" checked={cs} onChange={e => { setCs(e.target.checked); run(q, e.target.checked); }} /> Match case</label>
      <button className="x" aria-label="Close find" onClick={onClose}>×</button>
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
