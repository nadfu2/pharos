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
            <span className="row" style={{ gap: 5 }} role="radiogroup" aria-label="Folder colour">
              {TINTS.map(c => <button key={c} role="radio" aria-checked={(p.tint ?? st.bg) === c} aria-label={`Colour ${c}`} title="Folder colour" onClick={() => updateProject(x => { x.tint = c; })} style={{ width: 22, height: 22, borderRadius: '50%', background: c, border: (p.tint ?? st.bg) === c ? `3px solid ${st.fg}` : `1.5px solid ${st.fg}`, cursor: 'pointer', padding: 0 }} />)}
            </span>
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
  return (
    <div className="col" style={{ gap: 26 }}>
      <div className="grid2">
        <div className="col">
          <span className="mono">About</span>
          <textarea className="field" rows={3} value={p.description} placeholder="What is this project for?"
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
        <div className="card col" style={{ background: '#fff' }}>
          <span className="mono">Up next</span>
          {next ? (
            <>
              <span className="an" style={{ fontSize: 28, lineHeight: 1.05 }}>{word} {p.units.indexOf(next) + 1}: {next.title}</span>
              <div className="row"><StatusPill status={next.status} />{next.due && <span className="mono muted">Due {parseYmd(next.due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>}</div>
              <Link to="modules" className="ob" style={{ alignSelf: 'flex-start' }}>Open {word.toLowerCase()} →</Link>
            </>
          ) : <span className="muted">{p.units.length ? `All ${word.toLowerCase()}s done.` : `No ${word.toLowerCase()}s yet.`}</span>}
        </div>
      </div>

      <div className="grid2">
        <div className="col">
          <span className="mono">{word}s</span>
          {p.units.map((u, i) => (
            <div key={u.id} className="row" style={{ flexWrap: 'nowrap', borderBottom: '1px solid #E4DCCD', paddingBottom: 6 }}>
              <span className="num" style={{ fontSize: 18, width: 30 }}>{String(i + 1).padStart(2, '0')}</span>
              <span className="grow">{u.title}</span>
              <StatusPill status={u.status} onChange={s => updateProject((x, st) => { x.units[i].status = s; if (s === 'done') log(st, `${u.title} marked done`, x.id); })} />
            </div>
          ))}
        </div>
        <div className="col" style={{ gap: 18 }}>
          <div className="col">
            <span className="mono">Coming up</span>
            {upcoming.length === 0 && <span className="muted">Nothing scheduled.</span>}
            {upcoming.map(e => (
              <div key={e.id} className="row" style={{ flexWrap: 'nowrap' }}>
                <span className="mono" style={{ width: 110 }}>{parseYmd(e.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="grow">{e.title}</span><span className="mono muted">{e.time}</span>
              </div>
            ))}
          </div>
          <div className="col">
            <span className="mono">Latest in group chat</span>
            {p.messages.slice(-2).map(m => <div key={m.id}><strong>{m.author}</strong> <span className="muted" style={{ fontSize: 13 }}>{timeAgo(m.at)}</span><div>{m.text}</div></div>)}
            {p.messages.length === 0 && <span className="muted">No messages yet.</span>}
          </div>
          <div className="row">
            <span className="pill">{p.files.length} files</span>
            <span className="pill">{p.minis.length} mini projects</span>
            <span className="pill">{p.docs.length} docs</span>
            <span className="pill">{p.reflections.length} reflections</span>
          </div>
        </div>
      </div>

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
