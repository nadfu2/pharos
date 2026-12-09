import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { FOLDER_COLORS, emptyState, newProject, uid } from '../store';
import { LogoMark } from '../ui';

const STEPS = ['You', 'About', 'First folder', 'Goals'];
const GOAL_IDEAS = ['Finish a course', 'Ship a project', 'Learn a language', 'Build a habit'];

export default function Setup() {
  const { profile, user, saveProfile, logout } = useAuth();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile?.name || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [city, setCity] = useState(profile?.city || '');
  const [folderName, setFolderName] = useState('');
  const [kind, setKind] = useState<'learning' | 'creative'>('learning');
  const [color, setColor] = useState(FOLDER_COLORS[0]);
  const [goals, setGoals] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [avail, setAvail] = useState<{ ok: boolean; msg: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Check the username as they type
  useEffect(() => {
    setAvail(null);
    if (!username) return;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/username-available?u=${encodeURIComponent(username)}`);
        const b = await r.json();
        setAvail({ ok: !!b.available, msg: b.available ? 'Available' : b.reason || 'Not available' });
      } catch { setAvail(null); }
    }, 350);
    return () => clearTimeout(t);
  }, [username]);

  const canNext = step === 0 ? !!name.trim() && !!avail?.ok : true;
  const toggleGoal = (g: string) => setGoals(x => (x.includes(g) ? x.filter(y => y !== g) : x.length < 3 ? [...x, g] : x));

  const finish = async (skipFolder = false) => {
    setError(''); setBusy(true);
    try {
      const p = { name: name.trim(), tagline: bio.trim(), city: city.trim(), username: username.trim() };
      const state = emptyState(p);
      if (!skipFolder && folderName.trim()) {
        const proj = newProject(folderName.trim(), kind, kind === 'learning' ? 'Course' : 'Creative', color, kind === 'learning' ? 4 : 5);
        state.projects.push(proj);
        state.activity.push({ id: uid(), text: `Created ${proj.name}`, at: Date.now(), projectId: proj.id });
      }
      state.goals = goals.map(text => ({ id: uid(), text, done: false }));
      const r = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: state }) });
      if (!r.ok) throw new Error('state');
      const msg = await saveProfile({ name: p.name, username: p.username, bio: p.tagline, city: p.city, setupDone: true });
      if (msg) { setError(msg); setBusy(false); }
    } catch {
      setError('Could not save your setup. Check your connection and try again.'); setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="col" style={{ width: 640, maxWidth: '100%', gap: 18 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="an logo"><LogoMark />Pharos</div>
          <span className="mono muted" style={{ fontSize: 12 }}>{user?.email} · <button style={{ border: 0, background: 'none', cursor: 'pointer', textDecoration: 'underline', font: 'inherit', textTransform: 'inherit' }} onClick={logout}>Log out</button></span>
        </div>
        <ol className="row" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 8 }} aria-label="Setup steps">
          {STEPS.map((s, i) => (
            <li key={s} className="pill" style={{ color: i === step ? '#2A2520' : '#8C8476', background: i === step ? '#EFE2C6' : 'transparent' }} aria-current={i === step ? 'step' : undefined}>{i + 1}. {s}</li>
          ))}
        </ol>
        <div className="panel col" style={{ borderRadius: 16, gap: 16, minHeight: 0 }}>
          {step === 0 && <>
            <h1 className="an" style={{ fontSize: 34, lineHeight: 1 }}>Who are you?</h1>
            <label className="lbl"><span>Your name</span><input className="field" autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)} /></label>
            <label className="lbl"><span>Username</span>
              <input className="field" value={username} maxLength={20} onChange={e => setUsername(e.target.value.replace(/\s/g, ''))} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              <span style={{ fontSize: 13, textTransform: 'none', letterSpacing: 0, fontFamily: 'Inter', color: avail ? (avail.ok ? '#6E7D50' : '#A9533C') : '#5C564C' }}>
                {avail ? avail.msg : 'Friends use this to find you. 3 to 20 letters, numbers or underscores.'}
              </span>
            </label>
          </>}
          {step === 1 && <>
            <h1 className="an" style={{ fontSize: 34, lineHeight: 1 }}>A little about you</h1>
            <label className="lbl"><span>Short bio (optional)</span><input className="field" value={bio} maxLength={200} placeholder="e.g. Engineer, learning to code." onChange={e => setBio(e.target.value)} /></label>
            <label className="lbl"><span>City (optional)</span><input className="field" value={city} maxLength={60} onChange={e => setCity(e.target.value)} /></label>
          </>}
          {step === 2 && <>
            <h1 className="an" style={{ fontSize: 34, lineHeight: 1 }}>Your first folder</h1>
            <label className="lbl"><span>What are you working on?</span><input className="field" autoFocus value={folderName} placeholder="e.g. Python for Engineers" onChange={e => setFolderName(e.target.value)} /></label>
            <div className="row">
              <button type="button" className={`ob ${kind === 'learning' ? 'on' : ''}`} onClick={() => setKind('learning')}>Learning · modules</button>
              <button type="button" className={`ob ${kind === 'creative' ? 'on' : ''}`} onClick={() => setKind('creative')}>Creative · stages</button>
            </div>
            <div className="row">{FOLDER_COLORS.map(c => <button type="button" key={c} aria-label={`Colour ${c}`} onClick={() => setColor(c)} style={{ width: 34, height: 34, borderRadius: 6, background: c, border: color === c ? '3px solid #2A2520' : '1.5px solid #2A2520', cursor: 'pointer' }} />)}</div>
            <span className="muted" style={{ fontSize: 14 }}>You can skip this and add folders later.</span>
          </>}
          {step === 3 && <>
            <h1 className="an" style={{ fontSize: 34, lineHeight: 1 }}>Pick up to 3 goals</h1>
            <div className="chips">
              {[...GOAL_IDEAS, ...goals.filter(g => !GOAL_IDEAS.includes(g))].map(g => <button type="button" key={g} className={`ob ${goals.includes(g) ? 'on' : ''}`} style={{ textTransform: 'none', letterSpacing: 0 }} onClick={() => toggleGoal(g)}>{g}</button>)}
            </div>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="field" value={custom} placeholder="Or write your own" maxLength={40} onChange={e => setCustom(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && custom.trim()) { toggleGoal(custom.trim()); setCustom(''); } }} />
              <button type="button" className="ghost" onClick={() => { if (custom.trim()) { toggleGoal(custom.trim()); setCustom(''); } }}>+ Add</button>
            </div>
          </>}
          {error && <div role="alert" style={{ color: '#A9533C', fontWeight: 600 }}>{error}</div>}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button className="ob" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>Back</button>
            {step < 3
              ? <button className="btn" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</button>
              : <button className="btn" disabled={busy} onClick={() => finish()}>{busy ? 'Setting up…' : 'Finish'}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
