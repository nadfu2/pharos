import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { channelsOf, labelStyle, projectLabel, uid, useStore, type Project } from '../store';
import { timeAgo } from '../ui';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const chan = (m: { channel?: string }) => m.channel || 'general';

export default function Groups() {
  const { state, update, log } = useStore();
  const [sp, setSp] = useSearchParams();
  const groups = state.projects.filter(p => !p.finished && !p.archived);
  const g: Project | undefined = groups.find(p => p.id === sp.get('g')) ?? groups[0];
  const channels = g ? channelsOf(g) : [];
  const ch = g && channels.includes(sp.get('c') ?? '') ? sp.get('c')! : 'general';
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const me = state.profile.name || 'Me';
  const msgs = g ? g.messages.filter(m => chan(m) === ch) : [];
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [g?.id, ch, msgs.length]);

  if (!g) return <div className="empty">No groups yet. Every project gets its own group chat, so start a project first. <Link to="/" style={{ textDecoration: 'underline' }}>Go to the shelf</Link></div>;
  const st = labelStyle(projectLabel(g));
  const colorOf = (name: string) => state.friends.find(f => f.name === name)?.color || (name === me ? '#D9A441' : '#93A174');
  const go = (id: string, c?: string) => setSp(c ? { g: id, c } : { g: id });
  const count = (p: Project, c: string) => p.messages.filter(m => chan(m) === c).length;

  const send = () => {
    if (!text.trim()) return;
    update(s => { const p = s.projects.find(x => x.id === g.id); if (!p) return; p.messages.push({ id: uid(), author: me, text: text.trim(), at: Date.now(), channel: ch }); log(s, `New message in ${p.name} #${ch}`, p.id); });
    setText('');
  };
  const addChannel = () => {
    const n = newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!n) return;
    update(s => { const p = s.projects.find(x => x.id === g.id); if (p && !channelsOf(p).includes(n)) p.channels = [...channelsOf(p), n]; });
    setNewName(''); setAdding(false); go(g.id, n);
  };
  const people = [me, ...g.collaborators];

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
          {channels.map(c => (
            <button key={c} className={`cch ${c === ch ? 'on' : ''}`} onClick={() => go(g.id, c)}>
              <span><span style={{ opacity: .6 }}># </span>{c}</span>
              {count(g, c) > 0 && <span className="cnt">{count(g, c)}</span>}
            </button>
          ))}
          {adding
            ? <div className="row" style={{ padding: '6px 6px 0', flexWrap: 'nowrap' }}>
                <input className="field" autoFocus value={newName} maxLength={24} placeholder="channel-name" aria-label="New channel name" onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addChannel(); if (e.key === 'Escape') setAdding(false); }} />
                <button className="ob" style={{ color: '#F1EBDC', borderColor: '#F1EBDC' }} onClick={addChannel}>Add</button>
              </div>
            : <button className="cch" style={{ border: '1.5px dashed #F1EBDC', justifyContent: 'center', marginTop: 8 }} onClick={() => setAdding(true)}>+ Add channel</button>}
        </details>
      </aside>
      <div className="cmain">
        <header className="chead">
          <span><strong style={{ fontSize: 19 }}># {ch}</strong><span className="muted" style={{ marginLeft: 12 }}>{g.name}</span></span>
          <span className="row" style={{ gap: 12 }}>
            <span className="row" style={{ gap: 0 }} aria-label={`Members: ${people.join(', ')}`}>
              {people.slice(0, 5).map(n => <span key={n} title={n} className="av" style={{ background: colorOf(n), width: 32, height: 32, marginLeft: -8, border: '2px solid #E9DFC7', fontSize: 14 }}>{n[0]}</span>)}
            </span>
            <Link to={`/p/${g.id}/files`} className="ghost" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40 }}>Files</Link>
            <Link to={`/p/${g.id}`} className="ghost" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, background: st.bg, color: st.fg, borderStyle: 'solid' }}>Open project</Link>
          </span>
        </header>
        <div className="cmsgs" role="log" aria-live="polite">
          {msgs.length === 0 && <div className="empty">No messages in #{ch} yet. Say hello.</div>}
          {msgs.map(m => (
            <div key={m.id} className="cmsg">
              <span className="av" style={{ background: colorOf(m.author) }}>{m.author[0]}</span>
              <div className="grow">
                <span className="row" style={{ gap: 10, alignItems: 'baseline' }}>
                  <strong>{m.author}</strong><span className="mono muted" style={{ fontSize: 11.5 }}>{timeAgo(m.at)}</span>
                  {m.author === me && <button className="x" aria-label="Delete message" onClick={() => update(s => { const p = s.projects.find(x => x.id === g.id); if (p) p.messages = p.messages.filter(y => y.id !== m.id); })}>×</button>}
                </span>
                <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.55, maxWidth: 680 }}>{m.text}</p>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <div className="ccomp">
          <textarea className="field" rows={1} value={text} aria-label={`Message #${ch}`} placeholder={`Message #${ch}`} onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="btn" onClick={send} disabled={!text.trim()}>Send</button>
        </div>
      </div>
    </section>
  );
}
