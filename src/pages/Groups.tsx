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
  const voices = g?.voice ?? [];
  const vSel = g && voices.includes(sp.get('v') ?? '') ? sp.get('v')! : '';
  const ch = g && channels.includes(sp.get('c') ?? '') ? sp.get('c')! : 'general';
  const mic = useMic();
  const [addingVoice, setAddingVoice] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState<File[]>([]);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const [adding, setAdding] = useState<string | null>(null); // '' = new channel, 'name' = sub-channel of name
  const [newName, setNewName] = useState('');
  const [closed, setClosed] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('pharos:closed-channels') || '{}'); } catch { return {}; } });
  const toggle = (key: string) => setClosed(c => { const n = { ...c, [key]: !c[key] }; try { localStorage.setItem('pharos:closed-channels', JSON.stringify(n)); } catch { /* private mode */ } return n; });
  const endRef = useRef<HTMLDivElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const me = state.profile.name || 'Me';
  const msgs = g ? g.messages.filter(m => chan(m) === ch) : [];
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [g?.id, ch, msgs.length]);

  if (!g) return <div className="empty">No groups yet. Every project gets its own group chat, so start a project first. <Link to="/" style={{ textDecoration: 'underline' }}>Go to the shelf</Link></div>;
  const st = labelStyle(projectLabel(g));
  const colorOf = (name: string) => state.friends.find(f => f.name === name)?.color || (name === me ? '#D9A441' : '#93A174');
  const go = (id: string, c?: string) => setSp(c ? { g: id, c } : { g: id });
  const goVoice = (id: string, v: string) => setSp({ g: id, v });
  const inCall = (v: string) => mic.room === `${g.id}:${v}`;
  const addVoice = () => {
    const n = slug(newName); if (!n) return;
    update(s => { const p = s.projects.find(x => x.id === g.id); if (p && !(p.voice ?? []).includes(n)) p.voice = [...(p.voice ?? []), n]; });
    setNewName(''); setAddingVoice(false); goVoice(g.id, n);
  };
  const removeVoice = (v: string) => {
    if (!confirm(`Remove the voice channel ${v}?`)) return;
    if (inCall(v)) mic.leave();
    update(s => { const p = s.projects.find(x => x.id === g.id); if (p) p.voice = (p.voice ?? []).filter(x => x !== v); });
    go(g.id);
  };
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
  const row = (c: string, sub = false, kids = 0, isOpen = true) => (
    <div key={c} className={`chrow ${sub ? 'sub' : ''}`}>
      {!sub && (kids > 0
        ? <button className="caret" aria-expanded={isOpen} aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${c} sub-channels`} onClick={() => toggle(`${g.id}:${c}`)}>{isOpen ? '▾' : '▸'}</button>
        : <span className="caret" aria-hidden="true" />)}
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
          {tops.map(t => {
            const kids = subs(t);
            const isOpen = !closed[`${g.id}:${t}`] || parentOf(ch) === t || adding === t;
            return (
              <div key={t}>
                {row(t, false, kids.length, isOpen)}
                {isOpen && kids.map(c => row(c, true))}
                {!isOpen && kids.some(c => count(g, c) > 0) && <span className="mono" style={{ paddingLeft: 40, fontSize: 11, opacity: .7 }}>{kids.reduce((a, c) => a + count(g, c), 0)} in sub-channels</span>}
                {adding === t && <div style={{ paddingLeft: 28 }}>{nameInput}</div>}
              </div>
            );
          })}
          {adding === ''
            ? nameInput
            : <button className="cch" style={{ border: '1.5px dashed #F1EBDC', justifyContent: 'center', marginTop: 8 }} onClick={() => { setAdding(''); setNewName(''); }}>+ Add channel</button>}
        </details>
        <details open className="csec" style={{ marginTop: 6 }}><summary className="mono">Voice channels</summary>
          {voices.map(v => (
            <div key={v}>
              <div className="chrow">
                <span className="caret" aria-hidden="true" />
                <button className={`cch ${vSel === v ? 'on' : ''}`} onClick={() => goVoice(g.id, v)} aria-current={vSel === v ? 'true' : undefined}><span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><span style={{ opacity: .7, display: 'inline-flex' }}><SpeakerIcon /></span>{v}</span></button>
                <button className="chx" aria-label={`Remove voice channel ${v}`} title="Remove voice channel" onClick={() => removeVoice(v)}>×</button>
              </div>
              {inCall(v) && <div className="vwho"><span className={`vdot ${mic.speaking ? 'on' : ''}`} />{me}{mic.muted && <span style={{ opacity: .7 }}> (muted)</span>}</div>}
            </div>
          ))}
          {addingVoice
            ? <div className="row" style={{ padding: '6px 6px 0', flexWrap: 'nowrap' }}>
                <input className="field" autoFocus value={newName} maxLength={24} placeholder="lounge" aria-label="New voice channel name" onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addVoice(); if (e.key === 'Escape') setAddingVoice(false); }} />
                <button className="ob" style={{ color: '#F1EBDC', borderColor: '#F1EBDC' }} onClick={addVoice}>Add</button>
              </div>
            : <button className="cch" style={{ border: '1.5px dashed #F1EBDC', justifyContent: 'center', marginTop: 8 }} onClick={() => { setAddingVoice(true); setNewName(''); }}>+ Add voice channel</button>}
        </details>
        {mic.room && (
          <div className="vbar" role="status">
            <span className="row" style={{ gap: 8, flexWrap: 'nowrap', minWidth: 0 }}><i className="vdot on" /><span style={{ minWidth: 0 }}><strong style={{ display: 'block', fontSize: 13 }}>Voice connected</strong><span className="clamp1" style={{ display: 'block', fontSize: 12, opacity: .75 }}>{mic.room.split(':')[1]}</span></span></span>
            <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
              <button className="vbtn" aria-pressed={mic.muted} aria-label={mic.muted ? 'Unmute microphone' : 'Mute microphone'} title={mic.muted ? 'Unmute' : 'Mute'} onClick={mic.toggleMute} style={mic.muted ? { background: '#C9694E' } : undefined}><MicIcon off={mic.muted} /></button>
              <button className="vbtn" aria-label="Leave voice channel" title="Leave" onClick={mic.leave}>Leave</button>
            </span>
          </div>
        )}
      </aside>
      {vSel ? (
        <div className="cmain">
          <header className="chead">
            <span className="row" style={{ gap: 10 }}><SpeakerIcon size={20} /><strong style={{ fontSize: 19 }}>{vSel}</strong><span className="muted" style={{ marginLeft: 4 }}>{g.name}</span></span>
            <Link to={`/p/${g.id}`} className="ghost" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, background: st.bg, color: st.fg, borderStyle: 'solid' }}>Open project</Link>
          </header>
          <div className="cmsgs" style={{ alignItems: 'center', justifyContent: 'center', gap: 26 }}>
            <div className="vgrid">
              {inCall(vSel)
                ? <div className="vtile"><span className={`vavatar ${mic.speaking ? 'on' : ''}`} style={{ background: colorOf(me) }}>{me[0]}</span><strong>{me}</strong><span className="mono muted" style={{ fontSize: 11 }}>{mic.muted ? 'Muted' : mic.speaking ? 'Speaking' : 'Connected'}</span></div>
                : <span className="muted">Nobody is in this channel.</span>}
            </div>
            {mic.error && <span role="alert" style={{ color: '#A9533C', fontWeight: 600, maxWidth: 460, textAlign: 'center' }}>{mic.error}</span>}
            <div className="row" style={{ justifyContent: 'center' }}>
              {inCall(vSel)
                ? <><button className="ob" onClick={mic.toggleMute} aria-pressed={mic.muted} style={{ minHeight: 48 }}>{mic.muted ? 'Unmute' : 'Mute'}</button><button className="btn" onClick={mic.leave}>Leave channel</button></>
                : <button className="btn" onClick={() => mic.join(`${g.id}:${vSel}`)}>Join voice</button>}
            </div>
            <p className="muted" style={{ maxWidth: 460, textAlign: 'center', fontSize: 14, margin: 0 }}>Voice calls with friends need shared groups, which are not built yet. For now joining tests your microphone and shows when you are speaking. Nothing is recorded or sent anywhere.</p>
          </div>
        </div>
      ) : (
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
      )}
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

/** Microphone for a voice channel. Joining asks for the mic and shows when you are speaking. */
function useMic() {
  const [room, setRoom] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef(0);
  const ctx = useRef<AudioContext | null>(null);
  const mutedRef = useRef(false);
  const stop = () => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach(t => t.stop()); stream.current = null;
    ctx.current?.close().catch(() => {}); ctx.current = null;
    setSpeaking(false);
  };
  const join = async (key: string) => {
    stop(); setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s; mutedRef.current = false; setMuted(false);
      const ac = new AudioContext(); ctx.current = ac;
      const an = ac.createAnalyser(); an.fftSize = 512;
      ac.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.fftSize); let last = false;
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
        const now = !mutedRef.current && m / 128 > 0.08;
        if (now !== last) { last = now; setSpeaking(now); }
        raf.current = requestAnimationFrame(tick);
      };
      tick(); setRoom(key);
    } catch (e) {
      setRoom(null);
      setError((e as Error).name === 'NotAllowedError' ? 'Microphone access is blocked. Allow it from the lock icon in the address bar, then try again.'
        : (e as Error).name === 'NotFoundError' ? 'No microphone was found.' : 'Could not start the microphone on this browser.');
    }
  };
  const leave = () => { stop(); setRoom(null); };
  const toggleMute = () => { const m = !mutedRef.current; mutedRef.current = m; setMuted(m); stream.current?.getAudioTracks().forEach(t => { t.enabled = !m; }); if (m) setSpeaking(false); };
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { room, muted, speaking, error, join, leave, toggleMute };
}

function SpeakerIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12" /></svg>;
}
function MicIcon({ off, size = 18 }: { off?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />{off && <path d="M4 4l16 16" />}</svg>;
}
