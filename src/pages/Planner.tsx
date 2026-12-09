import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { FOLDER_COLORS, parseYmd, uid, useProject, ymd } from '../store';

export default function Planner() {
  const { pid } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(ymd());
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [color, setColor] = useState('');
  if (!p) return null;

  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7)); // back to Monday
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const items = [
    ...p.events.map(e => ({ id: e.id, date: e.date, title: e.title, time: e.time, color: e.color || p.color, unit: false })),
    ...p.units.filter(u => u.due).map(u => ({ id: u.id, date: u.due!, title: `${u.title} due`, time: '', color: '#2A2520', unit: true })),
  ];
  const on = (k: string) => items.filter(e => e.date === k).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const add = () => {
    if (!title.trim()) return;
    updateProject((x, s) => { x.events.push({ id: uid(), date: sel, time: time || undefined, title: title.trim(), color: color || undefined }); log(s, `Planned “${title.trim()}”`, x.id); });
    setTitle(''); setTime('');
  };
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div className="side" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px' }}>
      <div className="col" style={{ gap: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="an" style={{ fontSize: 34 }}>{month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
          <div className="row">
            <button className="ob" onClick={() => shift(-1)} aria-label="Previous month">←</button>
            <button className="ob" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSel(ymd()); }}>Today</button>
            <button className="ob" onClick={() => shift(1)} aria-label="Next month">→</button>
          </div>
        </div>
        <div className="cal">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="dow mono">{d}</div>)}
          {cells.map(d => {
            const k = ymd(d);
            const evs = on(k);
            return (
              <div key={k} className={`${d.getMonth() !== month.getMonth() ? 'out' : ''} ${k === ymd() ? 'today' : ''} ${k === sel ? 'sel' : ''}`} onClick={() => setSel(k)}
                role="button" tabIndex={0} aria-label={d.toDateString()} onKeyDown={e => e.key === 'Enter' && setSel(k)}>
                <span className="d an" style={{ fontSize: 16 }}>{d.getDate()}</span>
                {evs.slice(0, 3).map(e => <span key={e.id} className="ev" style={{ background: e.color }}>{e.time ? `${e.time} ` : ''}{e.title}</span>)}
                {evs.length > 3 && <span className="mono muted" style={{ fontSize: 11 }}>+{evs.length - 3} more</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="col" style={{ gap: 14 }}>
        <span className="an" style={{ fontSize: 26 }}>{parseYmd(sel).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        {on(sel).length === 0 && <span className="muted">Nothing planned.</span>}
        {on(sel).map(e => (
          <div key={e.id} className="row" style={{ flexWrap: 'nowrap', borderLeft: `4px solid ${e.color}`, paddingLeft: 10 }}>
            <span className="grow">{e.title}<br /><span className="mono muted" style={{ fontSize: 12 }}>{e.unit ? 'Due date · set in Modules' : e.time || 'All day'}</span></span>
            {!e.unit && <button className="x" aria-label={`Delete ${e.title}`} onClick={() => updateProject(x => { x.events = x.events.filter(y => y.id !== e.id); })}>×</button>}
          </div>
        ))}
        <div className="card col" style={{ background: '#fff' }}>
          <span className="mono">Add to this day</span>
          <input className="field" value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="e.g. Weekly call" />
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input type="time" className="field" value={time} onChange={e => setTime(e.target.value)} aria-label="Time (optional)" />
          </div>
          <div className="row">
            {['', ...FOLDER_COLORS].map(c => (
              <button key={c || 'default'} aria-label={c ? `Colour ${c}` : 'Folder colour'} onClick={() => setColor(c)}
                style={{ width: 26, height: 26, borderRadius: '50%', background: c || p.color, border: color === c ? '3px solid #2A2520' : '1.5px solid #2A2520', cursor: 'pointer' }} />
            ))}
          </div>
          <button className="btn" onClick={add} disabled={!title.trim()}>Add</button>
        </div>
      </div>
    </div>
  );
}
