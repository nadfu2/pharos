import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { Link } from 'react-router-dom';
import { FOLDER_COLORS, uid, useStore } from '../store';

interface Person { requestId: string; userId: string; name: string; username: string | null; unread?: number }
interface Lists { friends: Person[]; incoming: Person[]; outgoing: Person[] }
interface Msg { id: number; mine: boolean; text: string; at: number }

async function api(path: string, method = 'GET', data?: unknown) {
  const r = await fetch(path, { method, headers: data ? { 'content-type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  let body: any = null;
  try { body = await r.json(); } catch { /* empty */ }
  return { ok: r.ok, body };
}
const NET = 'Could not reach the server. Check your connection and try again.';

function Chat({ friend, onClose }: { friend: Person; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const pull = useCallback(async () => {
    try {
      const r = await api(`/api/dm?with=${encodeURIComponent(friend.userId)}&after=${last.current}`);
      if (!r.ok) { setErr(r.body?.error || NET); return; }
      const m: Msg[] = r.body.messages;
      if (m.length) { last.current = m[m.length - 1].id; setMsgs(x => [...x, ...m]); }
      setErr('');
    } catch { setErr(NET); }
  }, [friend.userId]);
  useEffect(() => {
    last.current = 0; setMsgs([]); pull();
    const t = setInterval(() => { if (!document.hidden) pull(); }, 4000);
    return () => clearInterval(t);
  }, [pull]);
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, [msgs.length]);
  const send = async () => {
    const t = text.trim(); if (!t) return;
    try {
      const r = await api('/api/dm', 'POST', { to: friend.userId, text: t });
      if (!r.ok) { setErr(r.body?.error || NET); return; }
      setText(''); setErr(''); pull();
    } catch { setErr(NET); }
  };
  return (
    <div className="dmbox">
      <div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
        <strong>Chat with {friend.name || friend.username}</strong>
        <button className="x" aria-label="Close chat" onClick={onClose}>×</button>
      </div>
      <div className="dmlist" ref={box}>
        {msgs.length === 0 && <span className="muted" style={{ fontSize: 14 }}>No messages yet. Say hi.</span>}
        {msgs.map(m => <div key={m.id} className={m.mine ? 'dmm mine' : 'dmm'}>{m.text}</div>)}
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="field" value={text} maxLength={2000} onChange={e => setText(e.target.value)} placeholder="Write a message" onKeyDown={e => e.key === 'Enter' && send()} />
        <button className="btn" onClick={send} disabled={!text.trim()}>Send</button>
      </div>
    </div>
  );
}

function Online() {
  const { profile } = useAuth();
  const [lists, setLists] = useState<Lists | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [uname, setUname] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [chat, setChat] = useState<Person | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await api('/api/friends');
      if (r.ok) { setLists(r.body); setLoadErr(''); } else setLoadErr(r.body?.error || NET);
    } catch { setLoadErr(NET); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 8000);
    return () => clearInterval(t);
  }, [load]);
  const act = async (path: string, data: unknown) => {
    try {
      const r = await api(path, 'POST', data);
      if (!r.ok) setMsg({ ok: false, text: r.body?.error || NET });
      return r;
    } catch { setMsg({ ok: false, text: NET }); return null; }
  };
  const add = async () => {
    const u = uname.trim(); if (!u) return;
    const r = await act('/api/friends/request', { username: u });
    if (r?.ok) {
      setMsg({ ok: true, text: r.body.result === 'accepted' ? `You and ${r.body.name} are now friends.` : `Request sent to ${r.body.name}. They need to accept it.` });
      setUname(''); load();
    }
  };
  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="panel col" style={{ borderRadius: 16, gap: 12 }}>
        <div>
          <span className="mono" style={{ fontSize: 11.5 }}>Your username</span>
          <div style={{ fontSize: 22 }}>{profile?.username ? <strong>@{profile.username}</strong> : <span className="muted">Not set yet. Choose one in your profile so friends can find you.</span>}</div>
          <div className="muted" style={{ fontSize: 14 }}>Give this to a friend. They type it below to send you a request.</div>
        </div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input className="field" value={uname} onChange={e => setUname(e.target.value)} placeholder="Friend's username, e.g. sam_k" style={{ maxWidth: 320 }} autoCapitalize="none" autoCorrect="off" onKeyDown={e => e.key === 'Enter' && add()} />
          <button className="btn" onClick={add} disabled={!uname.trim()}>Send request</button>
        </div>
        {msg && <div className={msg.ok ? 'muted' : 'err'} role="status" style={{ fontSize: 14 }}>{msg.text}</div>}
        {loadErr && <div className="err" role="alert">{loadErr}</div>}
      </div>

      {!!lists?.incoming.length && (
        <div className="panel col" style={{ borderRadius: 16, gap: 10 }}>
          <span className="mono" style={{ fontSize: 11.5 }}>Requests for you</span>
          {lists.incoming.map(p => (
            <div key={p.requestId} className="row" style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
              <span><strong>{p.name || p.username}</strong> <span className="muted">@{p.username}</span></span>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="btn" onClick={async () => { if ((await act('/api/friends/respond', { requestId: p.requestId, accept: true }))?.ok) { setMsg({ ok: true, text: `You and ${p.name || p.username} are now friends.` }); load(); } }}>Accept</button>
                <button className="btn ghost" onClick={async () => { if ((await act('/api/friends/respond', { requestId: p.requestId, accept: false }))?.ok) load(); }}>Decline</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {!!lists?.outgoing.length && (
        <div className="panel col" style={{ borderRadius: 16, gap: 10 }}>
          <span className="mono" style={{ fontSize: 11.5 }}>Waiting for them to accept</span>
          {lists.outgoing.map(p => (
            <div key={p.requestId} className="row" style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
              <span><strong>{p.name || p.username}</strong> <span className="muted">@{p.username}</span></span>
              <button className="btn ghost" onClick={async () => { if ((await act('/api/friends/remove', { userId: p.userId }))?.ok) load(); }}>Cancel</button>
            </div>
          ))}
        </div>
      )}

      <div className="panel col" style={{ borderRadius: 16, gap: 12 }}>
        <span className="mono" style={{ fontSize: 11.5 }}>Friends with accounts</span>
        {lists && lists.friends.length === 0 && <div className="empty">No friends yet. Send a request with their username.</div>}
        {lists?.friends.map(p => (
          <div key={p.userId} className="col" style={{ gap: 10 }}>
            <div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
              <span><strong style={{ fontSize: 18 }}>{p.name || p.username}</strong> <span className="muted">@{p.username}</span></span>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="btn" onClick={() => { setChat(chat?.userId === p.userId ? null : p); load(); }}>
                  {chat?.userId === p.userId ? 'Hide chat' : 'Message'}{!!p.unread && chat?.userId !== p.userId && <span className="badge"> {p.unread}</span>}
                </button>
                <button className="btn ghost" onClick={async () => { if (confirm(`Remove ${p.name || p.username}? Your messages with them will be deleted too.`)) { if ((await act('/api/friends/remove', { userId: p.userId }))?.ok) { if (chat?.userId === p.userId) setChat(null); load(); } } }}>Remove</button>
              </span>
            </div>
            {chat?.userId === p.userId && <Chat friend={p} onClose={() => setChat(null)} />}
          </div>
        ))}
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          Messages between friends are shared. Folders, group chat and voice calls are still private to each account for now.
        </p>
      </div>
    </div>
  );
}

export default function Friends() {
  const { state, update } = useStore();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const add = () => {
    if (!name.trim()) return;
    update(s => { s.friends.push({ id: uid(), name: name.trim(), note: note.trim(), color: FOLDER_COLORS[s.friends.length % FOLDER_COLORS.length] }); });
    setName(''); setNote('');
  };
  return (
    <section className="col" style={{ gap: 22 }}>
      <h1 className="an" style={{ fontSize: 44 }}>Friends</h1>
      <Online />
      <h2 className="an" style={{ fontSize: 28, margin: '8px 0 0' }}>Local contacts</h2>
      <div className="panel col" style={{ borderRadius: 16, gap: 16 }}>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="Name" style={{ maxWidth: 240 }} onKeyDown={e => e.key === 'Enter' && add()} />
          <input className="field" value={note} onChange={e => setNote(e.target.value)} placeholder="How you know them / what you work on" onKeyDown={e => e.key === 'Enter' && add()} />
          <button className="btn" onClick={add} disabled={!name.trim()}>Add</button>
        </div>
        {state.friends.length === 0 && <div className="empty">No friends yet.</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
          {state.friends.map(f => {
            const shared = state.projects.filter(p => p.collaborators.includes(f.name));
            return (
              <div key={f.id} className="card col" style={{ background: '#fff' }}>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <span className="an" style={{ width: 48, height: 48, borderRadius: '50%', background: f.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flex: 'none' }}>{f.name[0]}</span>
                  <div className="grow"><strong style={{ fontSize: 18 }}>{f.name}</strong><div className="muted" style={{ fontSize: 14 }}>{f.note}</div></div>
                  <button className="x" aria-label={`Remove ${f.name}`} onClick={() => { if (confirm(`Remove ${f.name}?`)) update(s => { s.friends = s.friends.filter(y => y.id !== f.id); }); }}>×</button>
                </div>
                <span className="mono" style={{ fontSize: 11.5 }}>Shared folders</span>
                <div className="chips">
                  {shared.length ? shared.map(p => <Link key={p.id} to={`/p/${p.id}`} className="pill" style={{ color: '#2A2520' }}><span className="dot" style={{ background: p.color }} />{p.name}</Link>)
                    : <span className="muted" style={{ fontSize: 14 }}>None yet. Add them from a folder's Overview.</span>}
                </div>
              </div>
            );
          })}
        </div>
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          Local contacts are just labels saved with your account. Use them to tag people on your folders; they are not linked to anyone's account.
        </p>
      </div>
    </section>
  );
}
