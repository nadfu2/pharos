import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { parseYmd, progress, unitWord, useProject, useStore, ymd, TINTS, TAB_DEFS, folderStyle, projectLabel, hasTab, tabsOf } from '../store';
import { hostOf } from './Links';
import { Modal, Ring, StatusPill } from '../ui';
import { Burndown, Gauge, Heatmap, MilestoneTrack, WeekBars, useActivityDays } from '../viz';

export default function ProjectLayout() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  if (!p) return <div className="empty">This folder doesn't exist any more. <Link to="/" style={{ textDecoration: 'underline' }}>Back home</Link></div>;
  const tabs: [string, string][] = [['', 'Overview'], ...tabsOf(p).map(id => [id, TAB_DEFS.find(t => t.id === id)!.label(p)] as [string, string])];
  const label = projectLabel(p); const st = folderStyle(p);
  return (
    <section className="sheet" style={{ background: st.bg, color: st.fg }}>
      <span className="sheet-tl" style={{ background: st.bg }}>{label}</span>
      <div className="sheet-body">
        <div className="phead" style={{ marginBottom: 18 }}>
          <div className="col" style={{ gap: 6 }}>
            <Link to="/" className="mono" style={{ opacity: .8 }}>← Shelf</Link>
            <h1 className="an" style={{ fontSize: 56, lineHeight: .95 }}>{p.name}{p.finished && <span className="pill" style={{ marginLeft: 12, verticalAlign: 'middle' }}>Finished</span>}{p.archived && <span className="pill" style={{ marginLeft: 12, verticalAlign: 'middle' }}>Archived</span>}</h1>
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
        <details className="pop addtab">
          <summary className="rtab-add" aria-label="Add or remove tabs" title="Add or remove tabs">+</summary>
          <div className="pop-body addtab-body" style={{ color: '#1E1D1B' }}>
            <span className="mono" style={{ fontSize: 11 }}>Tabs for this project</span>
            {TAB_DEFS.map(t => {
              const on = tabsOf(p).includes(t.id);
              return (
                <button key={t.id} className="addtab-row" aria-pressed={on} onClick={() => updateProject(x => { const cur = tabsOf(x); x.tabs = on ? cur.filter(i => i !== t.id) : [...cur, t.id]; })}>
                  <span className={`sq ${on ? 'done' : 'todo'}`} aria-hidden="true" />
                  <span className="grow"><strong style={{ display: 'block', fontSize: 14 }}>{t.label(p)}</strong><span className="muted" style={{ fontSize: 12 }}>{t.note}</span></span>
                </button>
              );
            })}
          </div>
        </details>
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
  const nextDue = p.units.filter(u => u.due && u.status !== 'done').sort((a, b) => a.due!.localeCompare(b.due!))[0];
  const act = useActivityDays(p, state);
  const showUnits = hasTab(p, 'modules') || p.units.length > 0;
  const devLeft = (p.dev ?? []).filter(i => !i.done).reduce((a, i) => a + i.points, 0);
  const bugs = (p.dev ?? []).filter(i => i.kind === 'bug' && !i.done).length;
  const nextRel = (p.releases ?? []).find(r => !r.done);
  const byPerson = new Map<string, number>();
  p.messages.forEach(m => byPerson.set(m.author, (byPerson.get(m.author) ?? 0) + 1));
  const people = [state.profile.name || 'Me', ...p.collaborators];
  const topMsgs = Math.max(1, ...people.map(n => byPerson.get(n) ?? 0));
  const colorOf = (n: string) => state.friends.find(f => f.name === n)?.color || (n === (state.profile.name || 'Me') ? '#D9CDB4' : '#93A174');
  return (
    <div className="col" style={{ gap: 20 }}>
      {showUnits && <>
      <div className="bento">
        <div className="tile b-ink">
          <Ring pct={progress(p)} size={130} fg="#D9A441" />
          <div className="col" style={{ gap: 10, minWidth: 0 }}>
            <span className="mono" style={{ opacity: .7 }}>Next up</span>
            {next ? <>
              <span className="an clamp" style={{ fontSize: 28, lineHeight: 1.05 }}>{next.title}</span>
              <span className="row" style={{ gap: 8 }}>
                <button className="btn" style={{ background: '#F1EBDC', color: '#1E1D1B', minHeight: 40 }} onClick={() => updateProject((x, s) => { const u = x.units.find(y => y.id === next.id); if (u) { u.status = 'done'; log(s, `${u.title} marked done`, x.id); } })}>Mark done</button>
                <Link to="modules" className="mono" style={{ textDecoration: 'underline' }}>Open →</Link>
              </span>
            </> : <span style={{ opacity: .8 }}>{p.units.length ? `All ${word.toLowerCase()}s done.` : `No ${word.toLowerCase()}s yet.`}</span>}
          </div>
        </div>
        <div className="tile b-olive" style={{ alignItems: 'center', justifyContent: 'space-between', flexDirection: 'column' }}>
          <span className="mono" style={{ alignSelf: 'flex-start' }}>Days to next due date</span>
          {nextDue ? <Gauge days={days(nextDue.due!)} /> : <span className="an" style={{ fontSize: 40 }}>None</span>}
          <span className="mono" style={{ opacity: .85 }}>{nextDue ? `${nextDue.title} · ${short(nextDue.due!)}` : 'Add a due date to a module'}</span>
        </div>
        <div className="tile b-slate" style={{ flexDirection: 'column', justifyContent: 'space-between', alignItems: 'stretch', gap: 14 }}>
          <span className="mono">Team · messages</span>
          {people.slice(0, 4).map(n => (
            <div key={n} className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
              <span className="av" style={{ background: colorOf(n), width: 34, height: 34, fontSize: 16 }}>{n[0]}</span>
              <span className="grow"><span className="bar" style={{ display: 'block', background: 'rgba(30,29,27,.18)' }}><span style={{ width: `${((byPerson.get(n) ?? 0) / topMsgs) * 100}%` }} /></span></span>
              <span className="mono" style={{ fontSize: 12 }}>{byPerson.get(n) ?? 0}</span>
            </div>
          ))}
          {people.length > 4 && <span className="mono">+{people.length - 4} more</span>}
        </div>
      </div>

      <div className="tile b-sand" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 14 }}>
        <span className="row" style={{ justifyContent: 'space-between' }}>
          <span className="mono">{word}s · {done}/{p.units.length} done</span>
          <Link to="modules" className="mono" style={{ textDecoration: 'underline' }}>See all</Link>
        </span>
        {p.units.length === 0 ? <span className="muted">No {word.toLowerCase()}s yet.</span> : (
          <div className={`blocks ${p.units.length > 12 ? 'many' : ''}`} role="list">
            {p.units.map((u, i) => (
              <div key={u.id} role="listitem" className="blk">
                <button className={`bk ${u.status}`} title={`${u.title}. Click to change status.`} aria-label={`${u.title}, ${u.status}`}
                  onClick={() => updateProject((x, s) => { const n = ({ todo: 'doing', doing: 'done', done: 'todo' } as const)[x.units[i].status]; x.units[i].status = n; if (n === 'done') log(s, `${u.title} marked done`, x.id); })}>
                  {u.status === 'done' ? '✓' : u.status === 'doing' ? '…' : ''}
                </button>
                <span className="mono" style={{ fontSize: 11 }}>{i + 1}{u.due && p.units.length <= 12 ? ` · ${short(u.due)}` : ''}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="tile b-ink" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <span className="mono" style={{ opacity: .75 }}>Milestones</span>
        <MilestoneTrack p={p} />
      </div>
      </>}

      {(hasTab(p, 'sprint') || hasTab(p, 'roadmap')) && (
        <div className="kpis">
          {hasTab(p, 'sprint') && <Link to="sprint" className="tile b-ink kpi"><span className="mono" style={{ opacity: .75 }}>Sprint points left</span><span className="an">{devLeft}</span></Link>}
          {hasTab(p, 'roadmap') && <Link to="roadmap" className="tile b-olive kpi"><span className="mono" style={{ opacity: .75 }}>Next release</span><span className="an">{nextRel?.name ?? 'None'}</span></Link>}
          {hasTab(p, 'sprint') && <Link to="sprint" className="tile b-slate kpi"><span className="mono">Open bugs</span><span className="an">{bugs}</span></Link>}
          {hasTab(p, 'roadmap') && <Link to="roadmap" className="tile b-sand kpi"><span className="mono">On the roadmap now</span><span className="an">{(p.roadmap ?? []).filter(r => r.lane === 'now').length}</span></Link>}
        </div>
      )}
      {(hasTab(p, 'sprint') || hasTab(p, 'roadmap')) && (
        <div className="bento2">
          {hasTab(p, 'sprint') && (
            <div className="tile b-ink" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <span className="mono" style={{ opacity: .75 }}>{p.sprint?.name ?? 'Sprint'} burndown</span>
              {p.sprint && (p.dev ?? []).length ? <Burndown p={p} /> : <span style={{ opacity: .8 }}>Add work items in <Link to="sprint" style={{ textDecoration: 'underline' }}>Sprint</Link> to see the burndown.</span>}
            </div>
          )}
          {hasTab(p, 'roadmap') && (
            <div className="tile b-sand" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
              <span className="mono">Roadmap</span>
              <div className="lanes">
                {(['now', 'next', 'later'] as const).map((l, k) => (
                  <div key={l} className="col" style={{ gap: 6 }}>
                    <span className="mono" style={{ fontSize: 11 }}>{l}</span>
                    {(p.roadmap ?? []).filter(r => r.lane === l).slice(0, 3).map(r => <span key={r.id} className="lane-card clamp1" style={{ background: ['#D9A441', '#8C95A6', '#BFB397'][k], fontSize: 13 }}>{r.title}</span>)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {hasTab(p, 'roadmap') && (p.releases ?? []).length > 0 && (
        <div className="tile b-slate" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <span className="mono">Releases</span>
          <ol className="rel">{(p.releases ?? []).map(r => <li key={r.id}><i className={`rel-dot ${r.done ? 'on' : ''}`} /><span className="mono">{r.name}</span></li>)}</ol>
        </div>
      )}
      {hasTab(p, 'links') && (p.links ?? []).length > 0 && (
        <div className="tile b-sand" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <span className="row" style={{ justifyContent: 'space-between' }}><span className="mono">Pinned apps and pages</span><Link to="links" className="mono" style={{ textDecoration: 'underline' }}>Manage</Link></span>
          <div className="pins">
            {(p.links ?? []).slice(0, 6).map(l => (
              <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className="pin" style={{ background: '#D9CDB4' }}>
                <span className="pin-ico an">{l.title[0]}</span>
                <span style={{ minWidth: 0 }}><strong className="clamp1" style={{ display: 'block' }}>{l.title}</strong><span className="mono clamp1" style={{ display: 'block', fontSize: 11, opacity: .7, textTransform: 'none' }}>{hostOf(l.url)}</span></span>
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="bento2">
        <div className="tile b-sand" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 14 }}>
          <span className="row" style={{ justifyContent: 'space-between' }}><span className="mono">Activity · 14 weeks</span><span className="mono" style={{ opacity: .7 }}>{act.streak} day streak</span></span>
          <Heatmap counts={act.counts} today={act.today} />
        </div>
        <div className="tile b-brown" style={{ flexDirection: 'column', alignItems: 'stretch', justifyContent: 'space-between', gap: 14 }}>
          <span className="mono" style={{ opacity: .8 }}>This week</span>
          <WeekBars counts={act.counts} today={act.today} />
        </div>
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
        <button className="ob" onClick={() => { updateProject(x => { if (x.archived) delete x.archived; else x.archived = true; }); if (!p.archived) nav('/'); }}>{p.archived ? 'Restore from archive' : 'Archive project'}</button>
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
      <div className="col" style={{ gap: 6 }}>
        <span className="mono" style={{ fontSize: 12 }}>Tabs to show</span>
        <div className="chips">
          {TAB_DEFS.map(t => { const on = tabsOf(p).includes(t.id); return (
            <button key={t.id} className={`ob ${on ? 'on' : ''}`} aria-pressed={on} title={t.note} onClick={() => updateProject(x => { const cur = tabsOf(x); x.tabs = on ? cur.filter(i => i !== t.id) : [...cur, t.id]; })}>{t.label(p)}</button>
          ); })}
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
