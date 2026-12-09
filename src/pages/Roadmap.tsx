import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { parseYmd, uid, useProject, type RoadItem } from '../store';

const LANES: { id: RoadItem['lane']; name: string; bg: string }[] = [
  { id: 'now', name: 'Now', bg: '#D9A441' }, { id: 'next', name: 'Next', bg: '#8C95A6' }, { id: 'later', name: 'Later', bg: '#BFB397' },
];

export default function Roadmap() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const [text, setText] = useState<Record<string, string>>({});
  const [rel, setRel] = useState(''); const [relDate, setRelDate] = useState('');
  if (!p) return null;
  const items = p.roadmap ?? []; const releases = p.releases ?? [];
  const add = (lane: RoadItem['lane']) => {
    const v = (text[lane] ?? '').trim(); if (!v) return;
    updateProject(x => { x.roadmap = [...(x.roadmap ?? []), { id: uid(), title: v, lane }]; });
    setText(t => ({ ...t, [lane]: '' }));
  };
  const move = (id: string, d: -1 | 1) => updateProject(x => { const it = (x.roadmap ?? []).find(y => y.id === id); if (!it) return; const i = LANES.findIndex(l => l.id === it.lane); const j = i + d; if (j >= 0 && j < 3) it.lane = LANES[j].id; });
  return (
    <div className="col" style={{ gap: 26 }}>
      <div className="lanes">
        {LANES.map(l => (
          <section key={l.id} className="col" style={{ gap: 8 }} aria-label={l.name}>
            <span className="mono">{l.name} · {items.filter(i => i.lane === l.id).length}</span>
            {items.filter(i => i.lane === l.id).map(it => (
              <div key={it.id} className="lane-card" style={{ background: l.bg }}>
                <span className="grow" style={{ fontWeight: 600 }}>{it.title}</span>
                <button className="x" style={{ color: '#1E1D1B' }} aria-label={`Move ${it.title} earlier`} disabled={l.id === 'now'} onClick={() => move(it.id, -1)}>←</button>
                <button className="x" style={{ color: '#1E1D1B' }} aria-label={`Move ${it.title} later`} disabled={l.id === 'later'} onClick={() => move(it.id, 1)}>→</button>
                <button className="x" style={{ color: '#1E1D1B' }} aria-label={`Remove ${it.title}`} onClick={() => updateProject(x => { x.roadmap = (x.roadmap ?? []).filter(y => y.id !== it.id); })}>×</button>
              </div>
            ))}
            <input className="field" value={text[l.id] ?? ''} maxLength={60} placeholder="+ Add" aria-label={`Add to ${l.name}`} onChange={e => setText(t => ({ ...t, [l.id]: e.target.value }))} onKeyDown={e => e.key === 'Enter' && add(l.id)} />
          </section>
        ))}
      </div>
      <section className="col" aria-label="Releases">
        <span className="mono">Releases</span>
        {releases.length === 0 ? <div className="empty">No releases yet. Add the versions you plan to ship.</div> : (
          <ol className="rel">
            {releases.map(r => (
              <li key={r.id}>
                <button className={`rel-dot ${r.done ? 'on' : ''}`} aria-pressed={r.done} aria-label={`${r.name}: ${r.done ? 'shipped' : 'planned'}. Click to change.`} onClick={() => updateProject(x => { const y = (x.releases ?? []).find(z => z.id === r.id); if (y) y.done = !y.done; })} />
                <span className="mono">{r.name}</span>
                {r.date && <span className="mono muted" style={{ fontSize: 11 }}>{parseYmd(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
                <button className="x" aria-label={`Remove ${r.name}`} onClick={() => updateProject(x => { x.releases = (x.releases ?? []).filter(z => z.id !== r.id); })}>×</button>
              </li>
            ))}
          </ol>
        )}
        <div className="row">
          <input className="field" style={{ width: 160 }} value={rel} maxLength={20} placeholder="v0.4" aria-label="Release name" onChange={e => setRel(e.target.value)} />
          <input className="field" style={{ width: 'auto' }} type="date" value={relDate} aria-label="Release date" onChange={e => setRelDate(e.target.value)} />
          <button className="btn" disabled={!rel.trim()} onClick={() => { updateProject(x => { x.releases = [...(x.releases ?? []), { id: uid(), name: rel.trim(), date: relDate || undefined, done: false }]; }); setRel(''); setRelDate(''); }}>+ Release</button>
        </div>
      </section>
    </div>
  );
}
