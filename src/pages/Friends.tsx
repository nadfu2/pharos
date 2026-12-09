import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FOLDER_COLORS, uid, useStore } from '../store';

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
          For now friends are labels on this device. Real accounts, invites and live co-editing come with the online sync in the next round.
        </p>
      </div>
    </section>
  );
}
