import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { uid, useProject, ymd, type DevItem } from '../store';
import { Burndown } from '../viz';

export default function Sprint() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const [title, setTitle] = useState(''); const [kind, setKind] = useState<DevItem['kind']>('task'); const [pts, setPts] = useState(2);
  if (!p) return null;
  const items = p.dev ?? [];
  const sp = p.sprint;
  const left = items.filter(i => !i.done).reduce((a, i) => a + i.points, 0);
  const total = items.reduce((a, i) => a + i.points, 0);
  const add = () => { if (!title.trim()) return; updateProject(x => { x.dev = [...(x.dev ?? []), { id: uid(), title: title.trim(), kind, points: Math.max(0, Math.min(99, pts)), done: false }]; }); setTitle(''); };
  const setSprint = (fn: (s: NonNullable<typeof sp>) => void) => updateProject(x => { x.sprint = x.sprint ?? { name: 'Sprint 1', start: ymd(), end: ymd(new Date(Date.now() + 13 * 86400000)) }; fn(x.sprint); });
  return (
    <div className="col" style={{ gap: 22 }}>
      <div className="row">
        <label className="lbl"><span>Sprint</span><input className="field" style={{ width: 160 }} value={sp?.name ?? ''} placeholder="Sprint 1" onChange={e => setSprint(s => { s.name = e.target.value; })} /></label>
        <label className="lbl"><span>Start</span><input className="field" type="date" value={sp?.start ?? ''} onChange={e => e.target.value && setSprint(s => { s.start = e.target.value; })} /></label>
        <label className="lbl"><span>End</span><input className="field" type="date" value={sp?.end ?? ''} onChange={e => e.target.value && setSprint(s => { s.end = e.target.value; })} /></label>
        <span className="grow" />
        <span className="an" style={{ fontSize: 40 }}>{left}<span className="muted" style={{ fontSize: 22 }}>/{total}</span></span><span className="mono muted">points left</span>
      </div>
      {sp && total > 0 && <div className="tile b-ink" style={{ flexDirection: 'column', alignItems: 'stretch' }}><span className="mono" style={{ opacity: .75 }}>{sp.name} burndown</span><Burndown p={p} /></div>}
      <div className="col" style={{ gap: 6 }}>
        <span className="mono">Work items</span>
        {items.length === 0 && <div className="empty">Add tasks and bugs with points. Tick them off and the burndown follows.</div>}
        {items.map(i => (
          <div key={i.id} className="row" style={{ flexWrap: 'nowrap', borderBottom: '1px solid #E4DCCD', paddingBottom: 6 }}>
            <input type="checkbox" checked={i.done} aria-label={`${i.title} done`} style={{ width: 20, height: 20 }} onChange={e => updateProject(x => { const y = (x.dev ?? []).find(z => z.id === i.id); if (y) { y.done = e.target.checked; y.doneAt = e.target.checked ? ymd() : undefined; } })} />
            <span className="grow" style={{ textDecoration: i.done ? 'line-through' : 'none', opacity: i.done ? .6 : 1 }}>{i.title}</span>
            <span className="pill" style={{ color: i.kind === 'bug' ? '#A9533C' : '#5C564C' }}>{i.kind}</span>
            <span className="mono" style={{ width: 50, textAlign: 'right' }}>{i.points} pt</span>
            <button className="x" aria-label={`Remove ${i.title}`} onClick={() => updateProject(x => { x.dev = (x.dev ?? []).filter(z => z.id !== i.id); })}>×</button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 8 }}>
          <input className="field grow" style={{ minWidth: 200 }} value={title} maxLength={80} placeholder="New task or bug" aria-label="New work item" onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
          <select className="field" style={{ width: 'auto' }} value={kind} aria-label="Type" onChange={e => setKind(e.target.value as DevItem['kind'])}><option value="task">Task</option><option value="bug">Bug</option></select>
          <input className="field" style={{ width: 80 }} type="number" min={0} max={99} value={pts} aria-label="Points" onChange={e => setPts(Number(e.target.value))} />
          <button className="btn" onClick={add} disabled={!title.trim()}>+ Add</button>
        </div>
      </div>
    </div>
  );
}
