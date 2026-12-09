import type { Project, State } from './store';
import { parseYmd, ymd } from './store';

const DAY = 86400000;
const dayNum = (d: Date) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / DAY);
const short = (s: string) => parseYmd(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Half-circle gauge showing days left. `max` is the span the arc stands for. */
export function Gauge({ days, max = 30, fg = '#F1EBDC' }: { days: number; max?: number; fg?: string }) {
  const frac = Math.max(0, Math.min(1, 1 - Math.max(days, 0) / max));
  const a = Math.PI * (1 - frac);
  const ex = 100 - 80 * Math.cos(Math.PI * frac), ey = 100 - 80 * Math.sin(Math.PI * frac);
  void a;
  return (
    <svg viewBox="0 0 200 110" width="200" role="img" aria-label={days < 0 ? `${-days} days late` : `${days} days left`}>
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={fg} strokeOpacity=".25" strokeWidth="16" />
      {frac > 0 && <path d={`M20 100 A80 80 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`} fill="none" stroke={fg} strokeWidth="16" />}
      <text x="100" y="92" textAnchor="middle" fontFamily="Anton, sans-serif" fontSize="46" fill={fg}>{Math.abs(days)}</text>
    </svg>
  );
}

/** Dated units laid out along a line, with a marker for today. */
export function MilestoneTrack({ p }: { p: Project }) {
  const pts = p.units.filter(u => u.due).map(u => ({ u, t: parseYmd(u.due!).getTime() })).sort((a, b) => a.t - b.t);
  if (!pts.length) return <span style={{ opacity: .75 }}>Add due dates to your modules and they show up here as milestones.</span>;
  const today = parseYmd(ymd()).getTime();
  const lo = Math.min(pts[0].t, today), hi = Math.max(pts[pts.length - 1].t, today);
  const span = Math.max(hi - lo, DAY);
  const x = (t: number) => 40 + ((t - lo) / span) * 720;
  const next = pts.find(q => q.u.status !== 'done');
  return (
    <svg viewBox="0 0 800 140" style={{ width: '100%', height: 'auto' }} role="img" aria-label={`${pts.length} milestones from ${short(ymd(new Date(lo)))} to ${short(ymd(new Date(hi)))}`}>
      <path d="M40 66 H760" stroke="#F1EBDC" strokeOpacity=".3" strokeWidth="3" />
      <path d={`M40 66 H${x(today).toFixed(0)}`} stroke="#F1EBDC" strokeWidth="4" />
      {pts.map(({ u, t }, i) => {
        const cx = x(t);
        const fill = u.status === 'done' ? '#F1EBDC' : u === next?.u || u.status === 'doing' ? '#D9A441' : 'none';
        const up = i % 2 === 0;
        return (
          <g key={u.id}>
            <rect x={cx - 11} y={55} width="22" height="22" transform={`rotate(45 ${cx} 66)`} fill={fill} stroke="#F1EBDC" strokeWidth="2.5" />
            <text x={cx} y={up ? 30 : 112} textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize="12" fill="#F1EBDC">{u.title.length > 20 ? u.title.slice(0, 19) + '…' : u.title}</text>
            <text x={cx} y={up ? 44 : 126} textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize="11" fill="#F1EBDC" fillOpacity=".65">{short(u.due!).toUpperCase()}</text>
          </g>
        );
      })}
      <path d={`M${x(today).toFixed(0)} 46 V86`} stroke="#C9694E" strokeWidth="2.5" />
      <text x={x(today)} y="98" textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize="11" fontWeight="600" fill="#C9694E" style={{ display: pts.length > 8 ? 'none' : undefined }}>TODAY</text>
    </svg>
  );
}

/** Activity per day for this project: 14 weeks, plus this week's bars and the current streak. */
export function useActivityDays(p: Project, s: State) {
  const counts = new Map<number, number>();
  const bump = (t: number) => { const d = dayNum(new Date(t)); counts.set(d, (counts.get(d) ?? 0) + 1); };
  s.activity.filter(a => a.projectId === p.id).forEach(a => bump(a.at));
  p.messages.forEach(m => bump(m.at));
  p.reflections.forEach(r => bump(parseYmd(r.date).getTime()));
  const today = dayNum(new Date());
  let streak = 0;
  for (let d = counts.get(today) ? today : today - 1; counts.get(d); d--) streak++;
  return { counts, today, streak };
}

export function Heatmap({ counts, today }: { counts: Map<number, number>; today: number }) {
  const shades = ['rgba(30,29,27,.12)', '#B9B79A', '#8C8F6E', '#5A5C45', '#1E1D1B'];
  const dow = (today + 3) % 7; // 0 = Monday (day 0 of the epoch was a Thursday)
  const start = today - dow - 13 * 7;
  const cells = [];
  for (let w = 0; w < 14; w++) for (let d = 0; d < 7; d++) {
    const n = start + w * 7 + d; const c = n > today ? -1 : counts.get(n) ?? 0;
    cells.push(<i key={n} className="cell" title={c < 0 ? '' : `${c} update${c === 1 ? '' : 's'}`} style={{ background: c < 0 ? 'transparent' : shades[Math.min(c, 4)] }} />);
  }
  return <div className="heat" role="img" aria-label="Activity over the last 14 weeks">{cells}</div>;
}

export function WeekBars({ counts, today }: { counts: Map<number, number>; today: number }) {
  const dow = (today + 3) % 7;
  const days = Array.from({ length: 7 }, (_, i) => today - dow + i);
  const max = Math.max(1, ...days.map(d => counts.get(d) ?? 0));
  return (
    <>
      <span style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 90 }} role="img" aria-label="Updates this week">
        {days.map(d => <i key={d} style={{ flex: 1, background: '#F1EBDC', height: Math.max(3, ((counts.get(d) ?? 0) / max) * 90), opacity: d > today ? .2 : 1, borderRadius: '3px 3px 0 0' }} />)}
      </span>
      <span className="mono" style={{ display: 'flex', justifyContent: 'space-between' }}>{'MTWTFSS'.split('').map((l, i) => <span key={i}>{l}</span>)}</span>
    </>
  );
}
