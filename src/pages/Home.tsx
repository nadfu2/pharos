import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { allLabels, folderStyle, labelStyle, parseYmd, progress, projectLabel, sameLabel, uid, useStore, ymd, type Project } from '../store';
import { Modal, NewProjectModal, Ring, timeAgo } from '../ui';
import { useAuth } from '../auth';

type Sort = 'recent' | 'progress' | 'due' | 'name' | 'label';
type Tab = 'today' | 'week' | 'activity' | 'friends';

export default function Home() {
  const { state, update } = useStore();
  const [tab, setTab] = useState<Tab>('today');
  const [newOpen, setNewOpen] = useState(false);
  const [editProfile, setEditProfile] = useState(false);
  const unseen = state.activity.filter(a => a.at > state.seenActivity).length;
  const active = state.projects.filter(p => !p.finished && !p.archived);
  const finished = state.projects.filter(p => p.finished && !p.archived);
  const archived = state.projects.filter(p => p.archived);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState<Sort>('recent');
  const labels = allLabels(state.projects);
  const lastTouched = (p: Project) => Math.max(p.created, ...state.activity.filter(a => a.projectId === p.id).map(a => a.at));
  const nextDue = (p: Project) => p.units.filter(u => u.due && u.status !== 'done').map(u => u.due!).sort()[0] ?? '9999';
  const shown = active.filter(p => filter === 'all' || sameLabel(projectLabel(p), filter)).sort((a, b) =>
    sort === 'progress' ? progress(b) - progress(a)
    : sort === 'name' ? a.name.localeCompare(b.name)
    : sort === 'label' ? projectLabel(a).localeCompare(projectLabel(b)) || a.name.localeCompare(b.name)
    : sort === 'due' ? nextDue(a).localeCompare(nextDue(b))
    : lastTouched(b) - lastTouched(a));

  const open = (t: Tab) => {
    setTab(t);
    if (t === 'activity') update(s => { s.seenActivity = Date.now(); });
  };
  const tabs: [Tab, string, string][] = [
    ['today', 'Today', '#FBF7EF'], ['week', 'This week', '#EFE2C6'], ['activity', 'Activity', '#EED6CC'], ['friends', 'Friends', '#DFE2D0'],
  ];

  return (
    <>
      <section aria-label="Your projects">
        <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div className="col" style={{ gap: 4 }}>
            <span className="mono">{greeting()},</span>
            <h1 className="an" style={{ fontSize: 56, lineHeight: 1 }}>{state.profile.name || 'You'}</h1>
            <span className="muted">Each folder is a project. Filter by label or sort to find one.</span>
          </div>
          <span className="mono">{active.length} in progress · {finished.length} finished</span>
        </div>
        <div className="shelf-bar">
          <div className="row" role="group" aria-label="Filter by label">
            <button className={`chip ${filter === 'all' ? 'on' : ''}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}><i style={{ background: '#1E1D1B' }} />All · {active.length}</button>
            {labels.map(l => {
              const n = active.filter(p => sameLabel(projectLabel(p), l)).length;
              if (!n && !sameLabel(filter, l)) return null;
              return <button key={l} className={`chip ${sameLabel(filter, l) ? 'on' : ''}`} aria-pressed={sameLabel(filter, l)} onClick={() => setFilter(l)}><i style={{ background: labelStyle(l).bg }} />{l} · {n}</button>;
            })}
          </div>
          <div className="row">
            <label className="row" style={{ gap: 6 }}><span className="mono">Sort</span>
              <select className="field" style={{ width: 'auto', minHeight: 40 }} value={sort} onChange={e => setSort(e.target.value as Sort)}>
                <option value="recent">Recent</option><option value="progress">Progress</option><option value="due">Next due</option><option value="name">Name</option><option value="label">Label</option>
              </select>
            </label>
            <button className="btn" onClick={() => setNewOpen(true)}>+ New project</button>
          </div>
        </div>
        {shown.length === 0
          ? <div className="empty" style={{ marginTop: 20 }}>{active.length ? 'No projects with this label.' : 'Your shelf is empty. Start with a project.'}</div>
          : <div className="dstack" aria-label="Projects">{shown.map((p, i) => <ShelfFolder key={p.id} p={p} i={i} z={shown.length - i} />)}</div>}
        {finished.length > 0 && (
          <details className="more" style={{ marginTop: 16 }}>
            <summary className="mono">Finished · {finished.length}</summary>
            <div className="row" style={{ marginTop: 10 }}>
              {finished.map(p => <Link key={p.id} to={`/p/${p.id}`} className="chip" style={{ background: folderStyle(p).bg, color: folderStyle(p).fg }}>{p.name}</Link>)}
            </div>
          </details>
        )}
      </section>

      {archived.length > 0 && (
        <details className="more" style={{ marginTop: 10 }}>
          <summary className="mono">Archive · {archived.length}</summary>
          <div className="col" style={{ gap: 8, marginTop: 10 }}>
            {archived.map(p => (
              <div key={p.id} className="row" style={{ flexWrap: 'nowrap', borderBottom: '1px solid #CFC6B5', paddingBottom: 8 }}>
                <span className="dot" style={{ background: folderStyle(p).bg, width: 14, height: 14 }} />
                <Link to={`/p/${p.id}`} className="grow" style={{ fontWeight: 600 }}>{p.name}<span className="mono muted" style={{ marginLeft: 10, fontSize: 11 }}>{projectLabel(p)}</span></Link>
                <button className="ob" onClick={() => update(s => { const x = s.projects.find(y => y.id === p.id); if (x) delete x.archived; })}>Restore</button>
                <button className="ob" style={{ color: '#A9533C' }} onClick={() => { if (confirm(`Delete “${p.name}” and everything in it? This can't be undone.`)) update(s => { s.projects = s.projects.filter(y => y.id !== p.id); }); }}>Delete</button>
              </div>
            ))}
          </div>
        </details>
      )}

      <details className="more" style={{ marginTop: 10 }}>
        <summary className="mono">Today, this week, activity</summary>
        <div style={{ marginTop: 14 }}>
      <section aria-label="Overview">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <nav className="ptabs" aria-label="Home views">
            {tabs.map(([id, label, bg]) => (
              <button key={id} className={`ptab ${tab === id ? 'on' : ''}`} style={{ background: bg }} onClick={() => open(id)} aria-pressed={tab === id}>
                {label}{id === 'activity' && unseen > 0 && <span className="badge">{unseen}</span>}
              </button>
            ))}
          </nav>
          <span className="mono" style={{ paddingBottom: 12 }}>
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
        </div>
        <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) minmax(0, 1fr)', gap: 34 }}>
          <div className="col" style={{ gap: 8, borderRight: '1.5px solid #2A2520', paddingRight: 30 }}>
            <span className="mono">{greeting()},</span>
            <button onClick={() => setEditProfile(true)} title="Edit profile" className="scr" style={{ fontSize: 70, lineHeight: 1, color: '#6B84B0', background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer' }}>
              {state.profile.name || 'You'}
            </button>
            <span className="muted" style={{ fontSize: 15 }}>{[state.profile.tagline, state.profile.city].filter(Boolean).join(' ')}</span>
            <span className="mono" style={{ marginTop: 'auto', fontSize: 13 }}>{active.length} active · {finished.length} finished</span>
          </div>
          <div>
            {tab === 'today' && <Today />}
            {tab === 'week' && <Week />}
            {tab === 'activity' && <ActivityList />}
            {tab === 'friends' && <FriendsMini />}
          </div>
        </div>
      </section>

        </div>
      </details>

      <Goals />
      {newOpen && <NewProjectModal onClose={() => setNewOpen(false)} />}
      {editProfile && <ProfileModal onClose={() => setEditProfile(false)} />}
    </>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function ShelfFolder({ p, i, z }: { p: Project; i: number; z: number }) {
  const label = projectLabel(p); const st = folderStyle(p);
  return (
    <Link className="df" to={`/p/${p.id}`} style={{ background: st.bg, color: st.fg, zIndex: z }} aria-label={`${p.name}, ${label}, ${progress(p)} percent done`}>
      <span className="dtn">{String(i + 1).padStart(2, '0')}</span>
      <span className="dmeta"><span className="mono">{label}</span><Ring pct={progress(p)} fg={st.fg} /></span>
      <span className="dv an">{p.name}</span>
    </Link>
  );
}

function Today() {
  const { state, update } = useStore();
  const [text, setText] = useState('');
  const today = ymd();
  const todos = state.todos.filter(t => t.date === today || (!t.done && t.date < today));
  const events = state.projects.flatMap(p => p.events.filter(e => e.date === today).map(e => ({ ...e, p })));
  const add = () => {
    if (!text.trim()) return;
    update(s => { s.todos.push({ id: uid(), text: text.trim(), done: false, date: today }); });
    setText('');
  };
  return (
    <div className="grid2">
      <div className="col" style={{ gap: 6 }}>
        <span className="an" style={{ fontSize: 30, lineHeight: 1, marginBottom: 6 }}>{todos.length} thing{todos.length === 1 ? '' : 's'} today</span>
        {todos.map(t => {
          const p = state.projects.find(x => x.id === t.projectId);
          return (
            <label key={t.id} className="row" style={{ minHeight: 30, gap: 10, flexWrap: 'nowrap' }}>
              <input type="checkbox" checked={t.done} onChange={() => update(s => { const x = s.todos.find(y => y.id === t.id)!; x.done = !x.done; })} style={{ width: 17, height: 17, accentColor: '#2A2520', margin: 0 }} />
              <span className="grow" style={{ textDecoration: t.done ? 'line-through' : 'none', opacity: t.done ? .6 : 1 }}>
                {t.text}{t.date < today && <span className="muted mono" style={{ fontSize: 11 }}> · carried over</span>}
              </span>
              {p && <span className="dot" style={{ background: p.color }} title={p.name} />}
              <button className="x" aria-label="Delete" onClick={e => { e.preventDefault(); update(s => { s.todos = s.todos.filter(y => y.id !== t.id); }); }}>×</button>
            </label>
          );
        })}
        <div className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
          <input className="field" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="Add a thing for today" />
          <button className="ghost" onClick={add}>+ Add</button>
        </div>
      </div>
      <div className="col">
        <span className="an" style={{ fontSize: 30, lineHeight: 1 }}>On today</span>
        {events.length === 0 && <span className="muted">Nothing on the calendar today.</span>}
        {events.map(e => (
          <Link key={e.id} to={`/p/${e.p.id}/planner`} style={{ display: 'flex', background: e.color || e.p.color, color: '#fff' }}>
            <span className="row" style={{ flex: 1, margin: 6, border: '1.5px solid #fff', padding: '8px 12px', justifyContent: 'space-between' }}>
              <span className="pf" style={{ fontSize: 19 }}>{e.title}</span><span className="mono">{e.time || 'All day'}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Week() {
  const { state } = useStore();
  const now = new Date();
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
  const all = state.projects.flatMap(p => [
    ...p.events.map(e => ({ id: e.id, date: e.date, title: e.title, time: e.time, color: e.color || p.color, p })),
    ...p.units.filter(u => u.due && u.status !== 'done').map(u => ({ id: u.id, date: u.due!, title: `${u.title} due`, time: '', color: p.color, p })),
  ]);
  const inWeek = all.filter(e => e.date >= ymd(days[0]) && e.date <= ymd(days[6])).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return (
    <div className="col" style={{ gap: 14 }}>
      <span className="an" style={{ fontSize: 30, lineHeight: 1 }}>The week</span>
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        {days.map(d => {
          const k = ymd(d); const isToday = k === ymd();
          const dots = all.filter(e => e.date === k);
          return (
            <div key={k} style={{ flex: 1, border: isToday ? 0 : '1px solid #CFC6B5', background: isToday ? '#2A2520' : 'transparent', color: isToday ? '#FBF7EF' : 'inherit', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 0', borderRadius: 6 }}>
              <span className="mono" style={{ fontSize: 11 }}>{d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
              <span className="an" style={{ fontSize: 22, lineHeight: 1 }}>{String(d.getDate()).padStart(2, '0')}</span>
              <span style={{ height: 8, display: 'flex', gap: 3 }}>{dots.slice(0, 4).map(e => <span key={e.id} className="dot" style={{ width: 7, height: 7, background: e.color }} />)}</span>
            </div>
          );
        })}
      </div>
      {inWeek.length === 0 && <span className="muted">Nothing planned this week. Add events in a project's Planner.</span>}
      {inWeek.map(e => (
        <Link key={e.id} to={`/p/${e.p.id}/planner`} className="row" style={{ flexWrap: 'nowrap' }}>
          <span className="dot" style={{ background: e.color }} />
          <span className="mono" style={{ width: 110 }}>{parseYmd(e.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })} {e.time}</span>
          <span className="grow">{e.title}</span>
          <span className="muted" style={{ fontSize: 14 }}>{e.p.name}</span>
        </Link>
      ))}
    </div>
  );
}

function ActivityList() {
  const { state } = useStore();
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="an" style={{ fontSize: 30, lineHeight: 1 }}>Activity</span>
      {state.activity.length === 0 && <span className="muted">Nothing yet.</span>}
      {state.activity.slice(0, 12).map(a => {
        const p = state.projects.find(x => x.id === a.projectId);
        return (
          <div key={a.id} className="row" style={{ flexWrap: 'nowrap', borderBottom: '1px solid #E4DCCD', paddingBottom: 6 }}>
            {p && <span className="dot" style={{ background: p.color }} />}
            <span className="grow">{p ? <Link to={`/p/${p.id}`}>{a.text}</Link> : a.text}</span>
            <span className="mono muted" style={{ fontSize: 12 }}>{timeAgo(a.at)}</span>
          </div>
        );
      })}
    </div>
  );
}

function FriendsMini() {
  const { state } = useStore();
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="an" style={{ fontSize: 30, lineHeight: 1 }}>Friends</span>
        <Link to="/friends" className="ob">Manage</Link>
      </div>
      <div className="row">
        {state.friends.map(f => {
          const shared = state.projects.filter(p => p.collaborators.includes(f.name));
          return (
            <div key={f.id} className="card row" style={{ padding: 12, flexWrap: 'nowrap', minWidth: 210 }}>
              <span className="an" style={{ width: 40, height: 40, borderRadius: '50%', background: f.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>{f.name[0]}</span>
              <span className="col" style={{ gap: 0 }}>
                <strong>{f.name}</strong>
                <span className="muted" style={{ fontSize: 13 }}>{shared.length ? shared.map(p => p.name).join(', ') : f.note}</span>
              </span>
            </div>
          );
        })}
        {state.friends.length === 0 && <span className="muted">No friends added yet.</span>}
      </div>
    </div>
  );
}

function Goals() {
  const { state, update } = useStore();
  const [text, setText] = useState('');
  const add = () => { if (!text.trim()) return; update(s => { s.goals.push({ id: uid(), text: text.trim(), done: false }); }); setText(''); };
  return (
    <section aria-label="Goals" className="col" style={{ alignItems: 'center', gap: 16, marginTop: 10 }}>
      <h2 className="mono" style={{ fontSize: 16, letterSpacing: '.16em' }}>Goals</h2>
      <div className="stamps">
        {state.goals.map(g => (
          <div key={g.id} style={{ position: 'relative' }}>
            <button className={`stamp ${g.done ? 'done' : ''}`} title="Click to mark done" onClick={() => update(s => { const x = s.goals.find(y => y.id === g.id)!; x.done = !x.done; })}>
              <span className="an" style={{ fontSize: 18, lineHeight: 1.05 }}>{g.text}</span>
              <span className="mono" style={{ fontSize: 11 }}>{g.done ? '✓ Done' : 'Goal'}</span>
            </button>
            <button className="x" aria-label={`Delete goal ${g.text}`} style={{ position: 'absolute', top: -10, right: -10 }} onClick={() => update(s => { s.goals = s.goals.filter(y => y.id !== g.id); })}>×</button>
          </div>
        ))}
      </div>
      <div className="row" style={{ flexWrap: 'nowrap', width: 420, maxWidth: '100%' }}>
        <input className="field" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="New goal" />
        <button className="ghost" onClick={add}>+ Goal</button>
      </div>
    </section>
  );
}

function ProfileModal({ onClose }: { onClose: () => void }) {
  const { state, update, reset } = useStore();
  const { saveProfile, logout, deleteAccount, user } = useAuth();
  const nav = useNavigate();
  const [p, setP] = useState(state.profile);
  const [confirm, setConfirm] = useState<'' | 'blank' | 'sample' | 'delete'>('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError('');
    const msg = await saveProfile({ name: p.name.trim(), username: state.profile.username || '', bio: p.tagline.trim(), city: p.city.trim(), setupDone: true });
    setBusy(false);
    if (msg) { setError(msg); return; }
    update(s => { s.profile = { ...s.profile, name: p.name.trim(), tagline: p.tagline.trim(), city: p.city.trim() }; });
    onClose();
  };
  return (
    <Modal title="Profile" onClose={onClose}>
      <label className="lbl"><span>Name</span><input className="field" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></label>
      <label className="lbl"><span>About</span><input className="field" value={p.tagline} onChange={e => setP({ ...p, tagline: e.target.value })} /></label>
      <label className="lbl"><span>City</span><input className="field" value={p.city} onChange={e => setP({ ...p, city: e.target.value })} /></label>
      <div className="muted" style={{ fontSize: 14 }}>Signed in as {user?.email}{state.profile.username ? ` · @${state.profile.username}` : ''}</div>
      {error && <div role="alert" style={{ color: '#A9533C', fontWeight: 600 }}>{error}</div>}
      <button className="btn" disabled={busy || !p.name.trim()} onClick={save}>Save</button>
      <hr style={{ border: 0, borderTop: '1px solid #CFC6B5', width: '100%' }} />
      {!confirm && (
        <div className="row">
          <button className="ob" onClick={() => setConfirm('blank')}>Clear all folders</button>
          <button className="ob" onClick={() => setConfirm('sample')}>Load sample data</button>
          <button className="ob" onClick={async () => { await logout(); }}>Log out</button>
          <button className="ob" style={{ color: '#A9533C' }} onClick={() => setConfirm('delete')}>Delete account</button>
        </div>
      )}
      {(confirm === 'blank' || confirm === 'sample') && (
        <div className="card col">
          <strong>{confirm === 'blank' ? 'Delete all your folders and start empty?' : 'Replace your folders with the sample data?'}</strong>
          <span className="muted" style={{ fontSize: 14 }}>This can't be undone.</span>
          <div className="row">
            <button className="btn" onClick={() => { reset(confirm === 'blank'); onClose(); nav('/'); }}>Yes, do it</button>
            <button className="ob" onClick={() => setConfirm('')}>Cancel</button>
          </div>
        </div>
      )}
      {confirm === 'delete' && (
        <div className="card col">
          <strong>Delete your account and all its data?</strong>
          <span className="muted" style={{ fontSize: 14 }}>This removes your account and everything saved online. Uploaded files on this device stay until you clear site data. It can't be undone.</span>
          <input className="field" type="password" autoComplete="current-password" placeholder="Enter your password to confirm" value={password} onChange={e => setPassword(e.target.value)} />
          <div className="row">
            <button className="btn" disabled={!password || busy} onClick={async () => { setBusy(true); const m = await deleteAccount(password); setBusy(false); if (m) setError(m); }}>Delete forever</button>
            <button className="ob" onClick={() => { setConfirm(''); setPassword(''); }}>Cancel</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
