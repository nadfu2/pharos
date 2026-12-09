import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { parseYmd, unitWord, useProject, ymd, type Unit } from '../store';

const DAY = 86400000;
const t = (s: string) => parseYmd(s).getTime();
const COL = { done: '#6F705A', doing: '#D9A441', todo: '#8C95A6', risk: '#C9694E' };

export default function Timeline() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const [zoom, setZoom] = useState<'month' | 'week'>('month');
  if (!p) return null;
  const word = unitWord(p);
  const today = t(ymd());
  const range = (u: Unit) => {
    const end = u.due ? t(u.due) : u.start ? t(u.start) + 6 * DAY : undefined;
    const start = u.start ? t(u.start) : end !== undefined ? end - 6 * DAY : undefined;
    return start !== undefined && end !== undefined ? { start, end: Math.max(end, start) } : null;
  };
  const rows = p.units.map((u, i) => ({ u, i, r: range(u) }));
  const dated = rows.filter(x => x.r);
  const edit = (i: number, fn: (u: Unit) => void) => updateProject(x => fn(x.units[i]));

  if (!dated.length) {
    return (
      <div className="col" style={{ gap: 14 }}>
        <div className="empty">Nothing is scheduled yet. Give a {word.toLowerCase()} a start and due date and it appears here as a bar.</div>
        {rows.map(({ u, i }) => <DateRow key={u.id} u={u} i={i} edit={edit} />)}
      </div>
    );
  }
  const lo = Math.min(...dated.map(x => x.r!.start), today) - 2 * DAY;
  const hi = Math.max(...dated.map(x => x.r!.end), today) + 3 * DAY;
  const span = hi - lo;
  const pc = (ms: number) => `${((ms - lo) / span) * 100}%`;
  const width = zoom === 'week' ? Math.max(900, (span / DAY) * 26) : undefined;
  const mname = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  const months: { at: number; name: string }[] = [{ at: lo, name: mname(new Date(lo)) }];
  for (let d = new Date(new Date(lo).getFullYear(), new Date(lo).getMonth() + 1, 1); d.getTime() <= hi; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push({ at: d.getTime(), name: mname(d) });
  const weeks: number[] = [];
  if (zoom === 'week') for (let d = lo - ((new Date(lo).getDay() + 6) % 7) * DAY; d <= hi; d += 7 * DAY) if (d >= lo) weeks.push(d);
  const status = (u: Unit) => (u.status === 'done' ? 'done' : u.due && t(u.due) < today ? 'risk' : u.status === 'doing' ? 'doing' : 'todo');
  const LABEL = 220;

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="mono muted">Bars come from each {word.toLowerCase()}'s start and due dates.</span>
        <span className="row" role="group" aria-label="Zoom">
          <button className={`ob ${zoom === 'month' ? 'on' : ''}`} aria-pressed={zoom === 'month'} onClick={() => setZoom('month')}>Month</button>
          <button className={`ob ${zoom === 'week' ? 'on' : ''}`} aria-pressed={zoom === 'week'} onClick={() => setZoom('week')}>Week</button>
        </span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: width ? width + LABEL : undefined, position: 'relative' }}>
          <div className="gr" style={{ gridTemplateColumns: `${LABEL}px minmax(0, 1fr)`, height: 30 }}>
            <span />
            <span style={{ position: 'relative' }}>
              {months.map(m => <span key={m.at} className="mono" style={{ position: 'absolute', left: `calc(${pc(m.at)} + 6px)`, top: 6 }}>{m.name}</span>)}
            </span>
          </div>
          <div className="gr" style={{ gridTemplateColumns: `${LABEL}px minmax(0, 1fr)`, background: 'rgba(217,164,65,.22)' }}>
            <span style={{ paddingLeft: 10, fontWeight: 600 }}>Milestones</span>
            <span style={{ position: 'relative', height: 46 }}>
              {dated.filter(x => x.u.due).map(({ u }) => (
                <span key={u.id} title={`${u.title} due ${u.due}`} style={{ position: 'absolute', left: pc(t(u.due!)), top: 14, width: 18, height: 18, marginLeft: -9, background: u.status === 'done' ? '#1E1D1B' : '#D9A441', transform: 'rotate(45deg)', border: '2px solid #1E1D1B' }} />
              ))}
            </span>
          </div>
          {rows.map(({ u, i, r }) => (
            <div key={u.id} className="gr" style={{ gridTemplateColumns: `${LABEL}px minmax(0, 1fr)` }}>
              <span className="clamp1" style={{ paddingLeft: 10, fontWeight: 600, fontSize: 15 }} title={u.title}>{i + 1}. {u.title}</span>
              <span style={{ position: 'relative', height: 46 }}>
                {months.map(m => <span key={m.at} style={{ position: 'absolute', left: pc(m.at), top: 0, bottom: 0, borderLeft: '1px solid rgba(30,29,27,.15)' }} />)}
                {weeks.map(w => <span key={w} style={{ position: 'absolute', left: pc(w), top: 0, bottom: 0, borderLeft: '1px solid rgba(30,29,27,.08)' }} />)}
                {r ? (
                  <span role="img" aria-label={`${u.title}: ${status(u)}`} title={`${u.title}\n${u.start ?? '…'} to ${u.due ?? '…'}`} style={{ position: 'absolute', left: pc(r.start), width: `calc(${(((r.end - r.start) / span) * 100).toFixed(2)}% + 6px)`, top: 8, height: 30, borderRadius: '4px 10px 10px 4px', background: COL[status(u)], overflow: 'hidden' }}>
                    {u.status === 'done' && <span style={{ display: 'block', width: '100%', height: '100%', background: 'rgba(30,29,27,.35)' }} />}
                  </span>
                ) : <span className="mono muted" style={{ position: 'absolute', left: 8, top: 14, fontSize: 11 }}>No dates</span>}
              </span>
            </div>
          ))}
          <span aria-hidden="true" style={{ position: 'absolute', left: `calc(${LABEL}px + (100% - ${LABEL}px) * ${(today - lo) / span})`, top: 0, bottom: 0, borderLeft: '2px solid #C9694E' }} />
        </div>
      </div>
      <div className="row mono" style={{ gap: 22 }}>
        <span style={{ color: COL.done }}>■ Done</span><span style={{ color: '#8A5A2B' }}>■ In progress</span><span style={{ color: COL.todo }}>■ Planned</span><span style={{ color: COL.risk }}>■ Late</span><span>◆ Due date</span><span style={{ color: '#C9694E' }}>| Today</span>
      </div>
      <details className="more">
        <summary className="mono">Edit dates</summary>
        <div className="col" style={{ gap: 8, marginTop: 10 }}>{rows.map(({ u, i }) => <DateRow key={u.id} u={u} i={i} edit={edit} />)}</div>
      </details>
    </div>
  );
}

function DateRow({ u, i, edit }: { u: Unit; i: number; edit: (i: number, fn: (u: Unit) => void) => void }) {
  return (
    <div className="row" style={{ flexWrap: 'nowrap' }}>
      <span className="grow clamp1">{i + 1}. {u.title}</span>
      <label className="row mono" style={{ gap: 6 }}>Start <input type="date" className="field" style={{ width: 'auto', minHeight: 34 }} value={u.start || ''} onChange={e => edit(i, x => { x.start = e.target.value || undefined; })} /></label>
      <label className="row mono" style={{ gap: 6 }}>Due <input type="date" className="field" style={{ width: 'auto', minHeight: 34 }} value={u.due || ''} onChange={e => edit(i, x => { x.due = e.target.value || undefined; })} /></label>
    </div>
  );
}
