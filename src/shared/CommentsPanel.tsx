import { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { uid } from '../store';
import { commentsMap, type Room } from './sync';

interface C { id: string; docId: string; parent: string | null; author: string; authorId: string; color: string; text: string; quote: string; at: number; resolved: boolean }
interface Me { id: string; name: string; color: string }

const when = (t: number) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function ranges(editor: Editor, cid: string) {
  let from = -1, to = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.marks.some(m => m.type.name === 'comment' && m.attrs.cid === cid)) {
      if (from < 0) from = pos; to = pos + node.nodeSize;
    }
  });
  return from < 0 ? null : { from, to };
}

export default function CommentsPanel({ editor, room, docId, me, registerClick, notify }: {
  editor: Editor; room: Room; docId: string; me: Me; registerClick: (fn: (cid: string) => void) => void; notify: (m: string) => void;
}) {
  const [all, setAll] = useState<C[]>([]);
  const [active, setActive] = useState('');
  const [draft, setDraft] = useState<{ from: number; to: number; quote: string } | null>(null);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<Record<string, string>>({});
  const [showResolved, setShowResolved] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const m = commentsMap(room.doc);
    const read = () => setAll([...m.values()] as unknown as C[]);
    read(); m.observeDeep(read);
    return () => m.unobserveDeep(read);
  }, [room]);
  useEffect(() => registerClick(cid => {
    setActive(cid);
    window.setTimeout(() => listRef.current?.querySelector(`[data-thread="${cid}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  }), [registerClick]);

  const threads = useMemo(() => all.filter(c => c.docId === docId && !c.parent).sort((a, b) => a.at - b.at), [all, docId]);
  const open = threads.filter(t => !t.resolved), resolved = threads.filter(t => t.resolved);
  const repliesOf = (id: string) => all.filter(c => c.parent === id).sort((a, b) => a.at - b.at);
  const css = [
    ...resolved.map(t => `.page .cmt[data-cid="${t.id}"]{background:transparent;border-bottom-color:transparent}`),
    active ? `.page .cmt[data-cid="${active}"]{background:rgba(217,164,65,.7)}` : '',
  ].join('\n');

  const sel = editor.state.selection;
  const startDraft = () => {
    if (sel.empty) { notify('Select the text you want to comment on first.'); return; }
    setDraft({ from: sel.from, to: sel.to, quote: editor.state.doc.textBetween(sel.from, sel.to, ' ').slice(0, 140) });
    setText('');
  };
  const post = () => {
    const t = text.trim(); if (!t || !draft) return;
    const cid = uid();
    editor.chain().setTextSelection({ from: draft.from, to: draft.to }).setMark('comment', { cid }).run();
    commentsMap(room.doc).set(cid, { id: cid, docId, parent: null, author: me.name, authorId: me.id, color: me.color, text: t, quote: draft.quote, at: Date.now(), resolved: false });
    setDraft(null); setText(''); setActive(cid);
  };
  const sendReply = (tid: string) => {
    const t = (reply[tid] || '').trim(); if (!t) return;
    const id = uid();
    commentsMap(room.doc).set(id, { id, docId, parent: tid, author: me.name, authorId: me.id, color: me.color, text: t, quote: '', at: Date.now(), resolved: false });
    setReply(r => ({ ...r, [tid]: '' }));
  };
  const setResolved = (t: C, v: boolean) => commentsMap(room.doc).set(t.id, { ...t, resolved: v });
  const remove = (t: C) => {
    if (!confirm('Delete this comment and its replies?')) return;
    const m = commentsMap(room.doc);
    room.doc.transact(() => { for (const r of repliesOf(t.id)) m.delete(r.id); m.delete(t.id); });
    editor.chain().command(({ tr, state }) => {
      state.doc.descendants((node, pos) => node.marks.forEach(mk => { if (mk.type.name === 'comment' && mk.attrs.cid === t.id) tr.removeMark(pos, pos + node.nodeSize, mk); }));
      return true;
    }).run();
  };
  const jump = (t: C) => {
    setActive(t.id);
    const r = ranges(editor, t.id);
    if (r) { editor.chain().focus().setTextSelection(r).scrollIntoView().run(); } else notify('That text was deleted.');
  };

  const renderThread = (t: C) => (
    <div className={`cthread${active === t.id ? ' on' : ''}${t.resolved ? ' done' : ''}`} data-thread={t.id}>
      <button className="cquote" onClick={() => jump(t)} title="Show in the document">“{t.quote || '…'}”</button>
      {[t, ...repliesOf(t.id)].map(c => (
        <div key={c.id} className="cmsg">
          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><span className="cdot" style={{ background: c.color }} /><strong style={{ fontSize: 14 }}>{c.author}</strong><span className="muted" style={{ fontSize: 12 }}>{when(c.at)}</span></div>
          <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.text}</div>
        </div>
      ))}
      {!t.resolved && (
        <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
          <input className="field" style={{ minHeight: 34, fontSize: 14 }} placeholder="Reply" aria-label="Reply" value={reply[t.id] || ''} onChange={e => setReply(r => ({ ...r, [t.id]: e.target.value }))} onKeyDown={e => e.key === 'Enter' && sendReply(t.id)} />
          <button className="ob" onClick={() => sendReply(t.id)} disabled={!(reply[t.id] || '').trim()}>Reply</button>
        </div>
      )}
      <div className="row" style={{ gap: 6 }}>
        <button className="ob" onClick={() => setResolved(t, !t.resolved)}>{t.resolved ? 'Reopen' : 'Resolve'}</button>
        {t.authorId === me.id && <button className="ob" onClick={() => remove(t)}>Delete</button>}
      </div>
    </div>
  );

  return (
    <aside className="cpanel" aria-label="Comments">
      <style>{css}</style>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong className="an" style={{ fontSize: 20 }}>Comments</strong>
        <button className="btn" style={{ minHeight: 34, padding: '0 12px' }} onClick={startDraft}>+ Comment</button>
      </div>
      {draft && (
        <div className="cthread on">
          <span className="cquote" style={{ cursor: 'default' }}>“{draft.quote}”</span>
          <textarea className="field" rows={3} autoFocus placeholder="Write a comment" aria-label="Comment" value={text} onChange={e => setText(e.target.value)} />
          <div className="row" style={{ gap: 6 }}>
            <button className="btn" style={{ minHeight: 34 }} onClick={post} disabled={!text.trim()}>Post</button>
            <button className="ob" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="clist" ref={listRef}>
        {!draft && open.length === 0 && <span className="muted" style={{ fontSize: 14 }}>No comments yet. Select some text and press “+ Comment”.</span>}
        {open.map(t => <div key={t.id}>{renderThread(t)}</div>)}
        {resolved.length > 0 && (
          <button className="ob" onClick={() => setShowResolved(v => !v)}>{showResolved ? 'Hide' : 'Show'} resolved ({resolved.length})</button>
        )}
        {showResolved && resolved.map(t => <div key={t.id}>{renderThread(t)}</div>)}
      </div>
    </aside>
  );
}
