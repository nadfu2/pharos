import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { parseYmd, progress, unitWord, useProject, useStore, ymd, TINTS, folderStyle, projectLabel } from '../store';
import { Modal, Ring, StatusPill, timeAgo } from '../ui';

export default function ProjectLayout() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  if (!p) return <div className="empty">This folder doesn't exist any more. <Link to="/" style={{ textDecoration: 'underline' }}>Back home</Link></div>;
  const tabs: [string, string][] = [
    ['', 'Overview'], ['modules', p.kind === 'learning' ? 'Modules' : 'Stages'], ['planner', 'Planner'], ['files', 'Files'],
    ['mini', 'Mini projects'], ['reflections', 'Reflections'], ['code', 'Code'], ['doc', 'Docs'],
  ];
  const label = projectLabel(p); const st = folderStyle(p);
  return (
    <section className="sheet" style={{ background: st.bg, color: st.fg }}>
      <span className="sheet-tl" style={{ background: st.bg }}>{label}</span>
      <div className="sheet-body">
        <div className="phead" style={{ marginBottom: 18 }}>
          <div className="col" style={{ gap: 6 }}>
            <Link to="/" className="mono" style={{ opacity: .8 }}>← Shelf</Link>
            <h1 className="an" style={{ fontSize: 56, lineHeight: .95 }}>{p.name}{p.finished && <span className="pill" style={{ marginLeft: 12, verticalAlign: 'middle' }}>Finished</span>}</h1>
          </div>
          <div className="row" style={{ gap: 12 }}>
            <Ring pct={progress(p)} size={56} fg={st.fg} />
            <span className="an" style={{ fontSize: 40 }}>{progress(p)}%</span>
            <details className="pop">
              <summary className="ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 40, borderColor: st.fg, listStyle: 'none' }}><i style={{ width: 14, height: 14, borderRadius: '50%', background: st.fg, display: 'inline-block' }} />Colour</summary>
            <span className="row pop-body" style={{ gap: 6, background: '#FBF7EF', padding: 10, borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.25\u0029' }} role="radiogroup" aria-label="Folder colour">
              {TINTS.map(c => <button key={c} role="radio" aria-checked={(p.tint ?? st.bg) === c} aria-label={`Colour ${c}`} title="Folder colour" onClick={() => updateProject(x => { x.tint = c; })} style={{ width: 22, height: 22, borderRadius: '50%', background: c, border: (p.tint ?? st.bg) === c ? `3px solid ${st.fg}` : `1.5px solid ${st.fg}`, cursor: 'pointer', padding: 0 }} />)}
            </span>
            </details>
            <Link to={`/groups?g=${p.id}`} className="ghost" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, borderColor: st.fg }}>Group chat</Link>
          </div>
        </div>
        <div className="ppanel"><Outlet /></div>
      </div>
      <nav className="sheet-rt" aria-label="Project sections">
        {tabs.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === ''} className={({ isActive }) => `rtab ${isActive ? 'on' : ''}`}>{label}</NavLink>
        ))}
      </nav>
    </section>
  );
}

export function Overview() {
  const { pid } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const { state } = useStore();
  const nav = useNavigate();
  const [settings, setSettings] = useState(false);
  if (!p) return null;
  const next = p.units.find(u => u.status !== 'done');
  const today = ymd();
  const upcoming = [
    ...p.events.map(e => ({ id: e.id, date: e.date, title: e.title, time: e.time })),
    ...p.units.filter(u => u.due && u.status !== 'done').map(u => ({ id: u.id, date: u.due!, title: `${u.title} due`, time: '' })),
  ].filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  const word = unitWord(p);
  const done = p.units.filter(u => u.status === 'done').length;
  const days = (d: string) => Math.round((parseYmd(d).getTime() - parseYmd(today).getTime()) / 86400000);
  const short = (d: string) => parseYmd(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const dueIn = next?.due ? days(next.due) : null;
  const st = folderStyle(p);
  return (
    <div className="col" style={{ gap: 24 }}>
      <div className="tiles">
        <div className="tile">
          <Ring pct={progress(p)} size={92} fg="#1E1D1B" />
          <div className="col" style={{ gap: 2 }}>
            <span className="an" style={{ fontSize: 40, lineHeight: 1 }}>{done}/{p.units.length}</span>
            <span className="mono muted">{word}s done</span>
          </div>
        </div>
        <div className="tile">
          <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
            <span className="mono muted">Up next</span>
            {next ? <>
              <span className="an clamp" style={{ fontSize: 24, lineHeight: 1.05 }}>{next.title}</span>
              <Link to="modules" className="mono" style={{ textDecoration: 'underline' }}>Open {word.toLowerCase()} →</Link>
            </> : <span className="muted">{p.units.length ? 'All done.' : `No ${word.toLowerCase()}s yet.`}</span>}
          </div>
          {dueIn !== null && <div className="col" style={{ alignItems: 'center', gap: 0 }}>
            <span className="an" style={{ fontSize: 44, lineHeight: 1, color: dueIn < 0 ? '#A9533C' : undefined }}>{Math.abs(dueIn)}</span>
            <span className="mono muted" style={{ fontSize: 11 }}>{dueIn < 0 ? 'days late' : dueIn === 0 ? 'today' : 'days left'}</span>
          </div>}
        </div>
        <div className="tile">
          <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
            <span className="mono muted">Coming up</span>
            {upcoming.length === 0 && <span className="muted">Nothing scheduled.</span>}
            {upcoming.slice(0, 3).map(e => (
              <span key={e.id} className="row" style={{ flexWrap: 'nowrap', gap: 8, fontSize: 14 }}>
                <span className="mono" style={{ flex: 'none' }}>{short(e.date)}</span><span className="clamp1">{e.title.replace(/ due$/, '')}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="col" style={{ gap: 8 }}>
        <span className="row" style={{ justifyContent: 'space-between' }}>
          <span className="mono">{word}s</span>
          <Link to="modules" className="mono muted" style={{ textDecoration: 'underline' }}>See all</Link>
        </span>
        {p.units.length === 0 ? <span className="muted">No {word.toLowerCase()}s yet.</span> : (
          <div className="track" role="list">
            {p.units.map((u, i) => (
              <button key={u.id} role="listitem" className={`step ${u.status} ${u === next ? 'now' : ''}`} title={`${i + 1}. ${u.title}: ${u.status === 'todo' ? 'to do' : u.status === 'doing' ? 'in progress' : 'done'}. Click to change.`}
                aria-label={`${u.title}, ${u.status}`} style={{ ['--c' as string]: st.bg }}
                onClick={() => updateProject((x, s) => { const n = ({ todo: 'doing', doing: 'done', done: 'todo' } as const)[x.units[i].status]; x.units[i].status = n; if (n === 'done') log(s, `${u.title} marked done`, x.id); })}>{i + 1}</button>
            ))}
          </div>
        )}
        <span className="muted" style={{ fontSize: 13 }}>Click a square to change its status: empty, half, filled.</span>
      </div>

      <details className="more">
        <summary className="mono">About and people</summary>
        <div className="col" style={{ marginTop: 10 }}>
          <textarea className="field" rows={2} value={p.description} placeholder="What is this project for?" aria-label="About this project"
            onChange={e => updateProject(x => { x.description = e.target.value; })} />
          <div className="row">
            <span className="mono">With</span>
            {p.collaborators.map(c => (
              <span key={c} className="pill">{c}<button className="x" style={{ fontSize: 14, padding: 0 }} aria-label={`Remove ${c}`} onClick={() => updateProject(x => { x.collaborators = x.collaborators.filter(n => n !== c); })}>×</button></span>
            ))}
            <select className="field" style={{ width: 'auto', minHeight: 34 }} value="" onChange={e => { const v = e.target.value; if (v) updateProject(x => { if (!x.collaborators.includes(v)) x.collaborators.push(v); }); }}>
              <option value="">+ Add friend</option>
              {state.friends.filter(f => !p.collaborators.includes(f.name)).map(f => <option key={f.id} value={f.name}>{f.name}</option>)}
            </select>
          </div>
        </div>
      </details>

      <div className="row" style={{ borderTop: '1px solid #CFC6B5', paddingTop: 16 }}>
        <button className="ob" onClick={() => setSettings(true)}>Project settings</button>
        <button className="ob" onClick={() => updateProject((x, st) => { x.finished = !x.finished; log(st, x.finished ? `Finished ${x.name}` : `Reopened ${x.name}`, x.id); })}>
          {p.finished ? 'Reopen project' : 'Mark project finished'}
        </button>
      </div>
      {settings && <SettingsModal onClose={() => setSettings(false)} onDeleted={() => nav('/')} />}
    </div>
  );
}

function SettingsModal({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const { update } = useStore();
  const [confirm, setConfirm] = useState(false);
  if (!p) return null;
  return (
    <Modal title="Project settings" onClose={onClose}>
      <label className="lbl"><span>Name</span><input className="field" value={p.name} onChange={e => updateProject(x => { x.name = e.target.value; })} /></label>
      <label className="lbl"><span>Label</span><input className="field" value={p.category} onChange={e => updateProject(x => { x.category = e.target.value; })} /></label>
      <div className="col" style={{ gap: 6 }}>
        <span className="mono" style={{ fontSize: 12 }}>Folder colour</span>
        <div className="row" role="radiogroup" aria-label="Folder colour">
          <button role="radio" aria-checked={!p.tint} className="ob" style={{ minHeight: 34 }} onClick={() => updateProject(x => { delete x.tint; })}>{!p.tint ? '✓ ' : ''}Match label</button>
          {TINTS.map(c => <button key={c} role="radio" aria-checked={p.tint === c} aria-label={`Colour ${c}`} onClick={() => updateProject(x => { x.tint = c; })} style={{ width: 34, height: 34, borderRadius: 6, background: c, border: p.tint === c ? '3px solid #2A2520' : '1.5px solid #2A2520', cursor: 'pointer' }} />)}
        </div>
      </div>
      {!confirm ? <button className="ob" style={{ alignSelf: 'flex-start', color: '#A9533C' }} onClick={() => setConfirm(true)}>Delete project</button> : (
        <div className="card col">
          <strong>Delete “{p.name}” and everything in it?</strong>
          <span className="muted" style={{ fontSize: 14 }}>This can't be undone.</span>
          <div className="row">
            <button className="btn" onClick={() => { update(s => { s.projects = s.projects.filter(x => x.id !== p.id); }); onClose(); onDeleted(); }}>Delete</button>
            <button className="ob" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
