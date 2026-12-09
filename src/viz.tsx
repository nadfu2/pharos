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

/** Dated units laid out along a line, with a marker for today. Long lists only label the key ones. */
export function MilestoneTrack({ p }: { p: Project }) {
  const pts = p.units.filter(u => u.due).map(u => ({ u, t: parseYmd(u.due!).getTime() })).sort((a, b) => a.t - b.t);
  if (!pts.length) return <span style={{ opacity: .75 }}>Add due dates to your modules and they show up here as milestones.</span>;
  const today = parseYmd(ymd()).getTime();
  const lo = Math.min(pts[0].t, today), hi = Math.max(pts[pts.length - 1].t, today);
  const span = Math.max(hi - lo, DAY);
  const x = (t: number) => 40 + ((t - lo) / span) * 720;
  const next = pts.find(q => q.u.status !== 'done');
  const many = pts.length > 6;
  const size = many ? 9 : 11;
  const labelled = (i: number) => !many || pts[i].u === next?.u || i === pts.length - 1 || (i === 0 && pts[0].t < today);
  const anchor = (cx: number) => (cx < 110 ? 'start' : cx > 690 ? 'end' : 'middle');
  const fmt = (n: string) => (n.length > 24 ? n.slice(0, 23) + '…' : n);
  // month ticks under the line
  const months: { t: number; n: string }[] = [];
  for (let d = new Date(new Date(lo).getFullYear(), new Date(lo).getMonth() + 1, 1); d.getTime() <= hi; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push({ t: d.getTime(), n: d.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase() });
  const step = Math.ceil(months.length / 9) || 1;
  return (
    <svg viewBox="0 0 800 150" style={{ width: '100%', height: 'auto' }} role="img" aria-label={`${pts.length} milestones from ${short(ymd(new Date(lo)))} to ${short(ymd(new Date(hi)))}${next ? `; next is ${next.u.title}` : ''}`}>
      <path d="M40 70 H760" stroke="#F1EBDC" strokeOpacity=".3" strokeWidth="3" />
      <path d={`M40 70 H${x(today).toFixed(0)}`} stroke="#F1EBDC" strokeWidth="4" />
      {months.filter((_, i) => i % step === 0).map(m => (
        <g key={m.t}><path d={`M${x(m.t).toFixed(0)} 98 V104`} stroke="#F1EBDC" strokeOpacity=".4" /><text x={x(m.t)} y="120" textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize="11" fill="#F1EBDC" fillOpacity=".5">{m.n}</text></g>
      ))}
      {pts.map(({ u, t }, i) => {
        const cx = x(t);
        const fill = u.status === 'done' ? '#F1EBDC' : u === next?.u || u.status === 'doing' ? '#D9A441' : '#1E1D1B';
        return (
          <g key={u.id}>
            <title>{`${u.title}, ${short(u.due!)}`}</title>
            <rect x={cx - size} y={70 - size} width={size * 2} height={size * 2} transform={`rotate(45 ${cx} 70)`} fill={fill} stroke="#F1EBDC" strokeWidth="2" />
            {labelled(i) && <>
              <text x={cx} y="28" textAnchor={anchor(cx)} fontFamily="'IBM Plex Mono', monospace" fontSize="12" fill="#F1EBDC">{fmt(u.title)}</text>
              <text x={cx} y="44" textAnchor={anchor(cx)} fontFamily="'IBM Plex Mono', monospace" fontSize="11" fill="#F1EBDC" fillOpacity=".65">{short(u.due!).toUpperCase()}</text>
            </>}
          </g>
        );
      })}
      <path d={`M${x(today).toFixed(0)} 52 V90`} stroke="#C9694E" strokeWidth="2.5" />
      <text x={x(today)} y="140" textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontSize="11" fontWeight="600" fill="#C9694E">TODAY</text>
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

/** Points left each day of the sprint against the ideal line. */
export function Burndown({ p }: { p: Project }) {
  const sp = p.sprint; const items = p.dev ?? [];
  if (!sp) return null;
  const s0 = dayNum(parseYmd(sp.start)), e0 = Math.max(dayNum(parseYmd(sp.end)), s0 + 1);
  const total = items.reduce((a, i) => a + i.points, 0) || 1;
  const today = dayNum(new Date());
  const X = (d: number) => 40 + ((d - s0) / (e0 - s0)) * 360;
  const Y = (v: number) => 20 + (1 - v / total) * 126;
  const left = (d: number) => total - items.filter(i => i.done && (i.doneAt ? dayNum(parseYmd(i.doneAt)) <= d : true)).reduce((a, i) => a + i.points, 0);
  const upto = Math.min(today, e0);
  const pts: string[] = [];
  for (let d = s0; d <= upto; d++) pts.push(`${X(d).toFixed(1)} ${Y(left(d)).toFixed(1)}`);
  return (
    <svg viewBox="0 0 420 180" style={{ width: '100%', maxWidth: 640 }} role="img" aria-label={`${sp.name} burndown: ${left(upto)} of ${total} points left`}>
      <g stroke="#F1EBDC" strokeOpacity=".15"><path d="M40 20 H400 M40 62 H400 M40 104 H400 M40 146 H400" /></g>
      <path d={`M${X(s0)} ${Y(total)} L${X(e0)} ${Y(0)}`} stroke="#F1EBDC" strokeOpacity=".5" strokeWidth="2" strokeDasharray="6 5" fill="none" />
      {pts.length > 0 && <path d={`M${pts.join(' L')}`} stroke="#D9A441" strokeWidth="4" fill="none" strokeLinejoin="round" />}
      {pts.length > 0 && <circle cx={X(upto)} cy={Y(left(upto))} r="6" fill="#D9A441" />}
      <g fontFamily="'IBM Plex Mono', monospace" fontSize="11" fill="#F1EBDC" fillOpacity=".7"><text x="6" y="24">{total}</text><text x="14" y="150">0</text></g>
    </svg>
  );
}
