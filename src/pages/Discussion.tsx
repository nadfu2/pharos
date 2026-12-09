import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { uid, useProject } from '../store';
import { timeAgo } from '../ui';

export default function Discussion() {
  const { pid } = useParams();
  const { project: p, updateProject, log, state } = useProject(pid);
  const [text, setText] = useState('');
  if (!p) return null;
  const me = state.profile.name || 'Me';
  const colorOf = (name: string) => state.friends.find(f => f.name === name)?.color || (name === me ? '#2A2520' : '#93A174');
  const send = () => {
    if (!text.trim()) return;
    updateProject((x, s) => { x.messages.push({ id: uid(), author: me, text: text.trim(), at: Date.now() }); log(s, `New message in ${x.name}`, x.id); });
    setText('');
  };
  return (
    <div className="col" style={{ gap: 16, maxWidth: 820 }}>
      {p.messages.length === 0 && <div className="empty">No messages yet. Start the conversation.</div>}
      {p.messages.map(m => (
        <div key={m.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 12 }}>
          <span className="an" style={{ flex: 'none', width: 38, height: 38, borderRadius: '50%', background: colorOf(m.author), color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{m.author[0]}</span>
          <div className="grow card" style={{ padding: '10px 14px', background: m.author === me ? '#fff' : '#FBF7EF' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{m.author}</strong>
              <span className="row" style={{ gap: 4 }}>
                <span className="mono muted" style={{ fontSize: 11.5 }}>{timeAgo(m.at)}</span>
                {m.author === me && <button className="x" aria-label="Delete message" onClick={() => updateProject(x => { x.messages = x.messages.filter(y => y.id !== m.id); })}>×</button>}
              </span>
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
          </div>
        </div>
      ))}
      <div className="col">
        <textarea className="field" rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Write a message… (Ctrl+Enter to send)"
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }} />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted" style={{ fontSize: 13 }}>Messages stay on this device until accounts and sync are added.</span>
          <button className="btn" onClick={send} disabled={!text.trim()}>Send</button>
        </div>
      </div>
    </div>
  );
}
