import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { get, set } from 'idb-keyval';
import { channelsOf, labelStyle, projectLabel, uid, useStore, type Attachment, type Project } from '../store';
import { download, timeAgo } from '../ui';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const chan = (m: { channel?: string }) => m.channel || 'general';
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const MAX = 25 * 1048576;
const slug = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const parentOf = (c: string) => (c.includes('/') ? c.split('/')[0] : '');
const nice = (c: string) => c.replace('/', ' / ');

export default function Groups() {
  const { state, update, log } = useStore();
  const [sp, setSp] = useSearchParams();
  const groups = state.projects.filter(p => !p.finished && !p.archived);
  const g: Project | undefined = groups.find(p => p.id === sp.get('g')) ?? groups[0];
  const channels = g ? channelsOf(g) : [];
  const ch = g && channels.includes(sp.get('c') ?? '') ? sp.get('c')! : 'general';
  const [text, setText] = useState('');
  const [pending, setPending] = useState<File[]>([]);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState<string | null>(null); // '' = new channel, 'name' = sub-channel of name
  const [newName, setNewName] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const me = state.profile.name || 'Me';
  const msgs = g ? g.messages.filter(m => chan(m) === ch) : [];
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [g?.id, ch, msgs.length]);

  if (!g) return <div className="empty">No groups yet. Every project gets its own group chat, so start a project first. <Link to="/" style={{ textDecoration: 'underline' }}>Go to the shelf</Link></div>;
  const st = labelStyle(projectLabel(g));
  const colorOf = (name: string) => state.friends.find(f => f.name === name)?.color || (name === me ? '#D9A441' : '#93A174');
  const go = (id: string, c?: string) => setSp(c ? { g: id, c } : { g: id });
  const count = (p: Project, c: string) => p.messages.filter(m => chan(m) === c).length;
  const tops = channels.filter(c => !parentOf(c));
  const subs = (t: string) => channels.filter(c => parentOf(c) === t);

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const ok: File[] = []; let bad = '';
    for (const f of Array.from(list)) { if (f.size > MAX) bad = `${f.name} is over 25 MB.`; else ok.push(f); }
    setErr(bad); setPending(x => [...x, ...ok].slice(0, 10));
  };
  const send = async () => {
    if (!text.trim() && !pending.length) return;
    const files: Attachment[] = [];
    for (const f of pending) { const id = uid(); await set(`file:${id}`, f); files.push({ id, name: f.name, size: f.size, type: f.type }); }
    update(s => {
      const p = s.projects.find(x => x.id === g.id); if (!p) return;
      p.messages.push({ id: uid(), author: me, text: text.trim(), at: Date.now(), channel: ch, files: files.length ? files : undefined });
      // keep a copy in the project's Files tab too
      for (const f of files) p.files.push({ id: f.id, name: f.name, size: f.size, type: f.type, added: Date.now(), folder: 'Chat' });
      log(s, files.length ? `Shared ${files.length} file${files.length > 1 ? 's' : ''} in ${p.name} #${ch}` : `New message in ${p.name} #${ch}`, p.id);
    });
    setText(''); setPending([]); setErr('');
  };
  const addChannel = () => {
    const n = slug(newName); const parent = adding || '';
    if (!n) return;
    const id = parent ? `${parent}/${n}` : n;
    update(s => {
      const p = s.projects.find(x => x.id === g.id); if (!p) return;
      const cur = channelsOf(p);
      const next = [...cur];
      if (parent && !next.includes(parent)) next.push(parent);
      if (!next.includes(id)) next.push(id);
      p.channels = next;
    });
    setNewName(''); setAdding(null); go(g.id, id);
  };
  const removeChannel = (c: string) => {
    const doomed = channels.filter(x => x === c || parentOf(x) === c);
    const n = g.messages.filter(m => doomed.includes(chan(m))).length;
    if (!confirm(`Remove #${nice(c)}${doomed.length > 1 ? ' and its sub-channels' : ''}${n ? `, including ${n} message${n > 1 ? 's' : ''}` : ''}?`)) return;
    update(s => { const p = s.projects.find(x => x.id === g.id); if (!p) return; p.channels = channelsOf(p).filter(x => !doomed.includes(x)); p.messages = p.messages.filter(m => !doomed.includes(chan(m))); });
    go(g.id);
  };
  const people = [me, ...g.collaborators];
  const row = (c: string, sub = false) => (
    <div key={c} className={`chrow ${sub ? 'sub' : ''}`}>
      <button className={`cch ${c === ch ? 'on' : ''}`} onClick={() => go(g.id, c)} aria-current={c === ch ? 'true' : undefined}>
        <span><span style={{ opacity: .6 }}>{sub ? '↳ ' : '# '}</span>{sub ? c.split('/')[1] : c}</span>
        {count(g, c) > 0 && <span className="cnt">{count(g, c)}</span>}
      </button>
      {!sub && <button className="chx" aria-label={`Add a sub-channel to ${c}`} title="Add sub-channel" onClick={() => { setAdding(c); setNewName(''); }}>+</button>}
      {c !== 'general' && <button className="chx" aria-label={`Remove ${nice(c)}`} title="Remove channel" onClick={() => removeChannel(c)}>×</button>}
    </div>
  );
  const nameInput = (
    <div className="row" style={{ padding: '6px 6px 0', flexWrap: 'nowrap' }}>
      <input className="field" autoFocus value={newName} maxLength={24} placeholder={adding ? `sub-channel of ${adding}` : 'channel-name'} aria-label="New channel name" onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addChannel(); if (e.key === 'Escape') setAdding(null); }} />
      <button className="ob" style={{ color: '#F1EBDC', borderColor: '#F1EBDC' }} onClick={addChannel}>Add</button>
    </div>
  );

  return (
    <section className="chatapp" aria-label="My groups">
      <nav className="crail" aria-label="Your groups">
        {groups.map(p => {
          const s = labelStyle(projectLabel(p)); const on = p.id === g.id;
          return <button key={p.id} className={`ctile ${on ? 'on' : ''}`} aria-label={p.name} aria-current={on ? 'true' : undefined} title={p.name} onClick={() => go(p.id)} style={{ background: s.bg, color: s.fg }}>{initials(p.name)}</button>;
        })}
        <Link to="/" className="ctile add" aria-label="New project on the shelf" title="New project">+</Link>
      </nav>
      <aside className="cside">
        <span className="an" style={{ fontSize: 28, lineHeight: 1, padding: '0 14px' }}>{g.name}</span>
        <span className="mono" style={{ padding: '8px 14px 14px', opacity: .65 }}>{projectLabel(g)} · {people.length} member{people.length === 1 ? '' : 's'}</span>
        <details open className="csec"><summary className="mono">Channels</summary>
          {tops.map(t => (
            <div key={t}>
              {row(t)}
              {subs(t).map(c => row(c, true))}
              {adding === t && <div style={{ paddingLeft: 16 }}>{nameInput}</div>}
            </div>
          ))}
          {adding === ''
            ? nameInput
            : <button className="cch" style={{ border: '1.5px dashed #F1EBDC', justifyContent: 'center', marginTop: 8 }} onClick={() => { setAdding(''); setNewName(''); }}>+ Add channel</button>}
        </details>
      </aside>
      <div className="cmain" onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={e => { if (e.currentTarget === e.target) setOver(false); }} onDrop={e => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }} style={over ? { outline: '3px dashed #1E1D1B', outlineOffset: -8 } : undefined}>
        <header className="chead">
          <span><strong style={{ fontSize: 19 }}># {nice(ch)}</strong><span className="muted" style={{ marginLeft: 12 }}>{g.name}</span></span>
          <span className="row" style={{ gap: 12 }}>
            <span className="row" style={{ gap: 0 }} aria-label={`Members: ${people.join(', ')}`}>
              {people.slice(0, 5).map(n => <span key={n} title={n} className="av" style={{ background: colorOf(n), width: 32, height: 32, marginLeft: -8, border: '2px solid #E9DFC7', fontSize: 14 }}>{n[0]}</span>)}
            </span>
            <Link to={`/p/${g.id}/files`} className="ghost" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40 }}>Files</Link>
            <Link to={`/p/${g.id}`} className="ghost" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, background: st.bg, color: st.fg, borderStyle: 'solid' }}>Open project</Link>
          </span>
        </header>
        <div className="cmsgs" role="log" aria-live="polite">
          {msgs.length === 0 && <div className="empty">No messages in #{nice(ch)} yet. Say hello, or drop a file here.</div>}
          {msgs.map(m => (
            <div key={m.id} className="cmsg">
              <span className="av" style={{ background: colorOf(m.author) }}>{m.author[0]}</span>
              <div className="grow">
                <span className="row" style={{ gap: 10, alignItems: 'baseline' }}>
                  <strong>{m.author}</strong><span className="mono muted" style={{ fontSize: 11.5 }}>{timeAgo(m.at)}</span>
                  {m.author === me && <button className="x" aria-label="Delete message" onClick={() => update(s => { const p = s.projects.find(x => x.id === g.id); if (p) p.messages = p.messages.filter(y => y.id !== m.id); })}>×</button>}
                </span>
                {m.text && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.55, maxWidth: 680 }}>{m.text}</p>}
                {m.files?.map(f => <FileCard key={f.id} f={f} />)}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        {(pending.length > 0 || err) && (
          <div className="row" style={{ padding: '0 28px 8px' }}>
            {pending.map((f, i) => <span key={i} className="pill" style={{ background: '#F6F0E4' }}>{f.name} · {kb(f.size)}<button className="x" style={{ fontSize: 14, padding: 0 }} aria-label={`Remove ${f.name}`} onClick={() => setPending(x => x.filter((_, j) => j !== i))}>×</button></span>)}
            {err && <span role="alert" style={{ color: '#A9533C', fontWeight: 600, fontSize: 14 }}>{err}</span>}
          </div>
        )}
        <div className="ccomp">
          <button className="ob" style={{ minHeight: 52 }} onClick={() => fileIn.current?.click()} aria-label="Attach files" title="Attach files">+ File</button>
          <input ref={fileIn} type="file" multiple hidden onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
          <textarea className="field" rows={1} value={text} aria-label={`Message #${nice(ch)}`} placeholder={`Message #${nice(ch)}`} onChange={e => setText(e.target.value)}
            onPaste={e => { if (e.clipboardData.files.length) addFiles(e.clipboardData.files); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="btn" onClick={send} disabled={!text.trim() && !pending.length}>Send</button>
        </div>
      </div>
    </section>
  );
}

/** A file shared in chat. Images show a preview. Files live in this browser's storage. */
function FileCard({ f }: { f: Attachment }) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const isImg = f.type.startsWith('image/');
  useEffect(() => {
    if (!isImg) return;
    let u: string | null = null; let live = true;
    get<Blob>(`file:${f.id}`).then(b => { if (!live) return; if (!b) setMissing(true); else { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [f.id, isImg]);
  const open = async (save: boolean) => {
    const blob = await get<Blob>(`file:${f.id}`);
    if (!blob) { setMissing(true); return; }
    if (save) download(blob, f.name);
    else { const u = URL.createObjectURL(blob); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  };
  return (
    <div style={{ marginTop: 8 }}>
      {isImg && url && <img src={url} alt={f.name} style={{ maxWidth: 360, maxHeight: 280, borderRadius: 8, display: 'block', border: '1.5px solid rgba(30,29,27,.25)' }} />}
      <div className="row" style={{ flexWrap: 'nowrap', gap: 12, marginTop: 6, padding: '10px 14px', background: '#F6F0E4', borderRadius: '4px 10px 10px 10px', maxWidth: 400 }}>
        <span style={{ width: 30, height: 38, background: '#8C95A6', borderRadius: 3, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontSize: 9, fontWeight: 700, paddingBottom: 3 }}>{f.name.includes('.') ? f.name.split('.').pop()!.slice(0, 4).toUpperCase() : 'FILE'}</span>
        <span className="grow" style={{ minWidth: 0 }}><strong className="clamp1" style={{ display: 'block', fontSize: 14.5 }}>{f.name}</strong><span className="muted" style={{ fontSize: 13 }}>{missing ? 'Not on this device' : kb(f.size)}</span></span>
        {!missing && <><button className="ob" onClick={() => open(false)}>Open</button><button className="ob" onClick={() => open(true)}>Save</button></>}
      </div>
    </div>
  );
}
