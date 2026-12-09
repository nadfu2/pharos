import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { TAB_DEFS, allLabels, defaultTabs, labelStyle, newProject, useStore, type Status } from './store';
import { useAuth } from './auth';

export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.75} viewBox="150 80 212 370" aria-hidden="true">
      <polygon points="214,200 298,200 318,420 194,420" fill="#FBF7EF" stroke="#1E1D1B" strokeWidth="12" strokeLinejoin="round" />
      <polygon points="209,255 303,255 305.7,285 206.3,285" fill="#C9694E" />
      <polygon points="202.2,330 309.8,330 312.6,360 199.4,360" fill="#C9694E" />
      <rect x="198" y="188" width="116" height="12" fill="#1E1D1B" />
      <rect x="226" y="140" width="60" height="48" fill="#D9A441" stroke="#1E1D1B" strokeWidth="8" />
      <polygon points="216,140 256,106 296,140" fill="#1E1D1B" />
      <circle cx="256" cy="98" r="7" fill="#1E1D1B" />
      <rect x="168" y="420" width="176" height="22" fill="#1E1D1B" />
    </svg>
  );
}

export function Lighthouse() {
  return (
    <svg width="46" height="78" viewBox="0 0 46 78" aria-hidden="true">
      <path d="M16 22 L30 22 L35 74 L11 74 Z" fill="#FBF7EF" stroke="#2A2520" strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 10 h18 v12 h-18 Z" fill="#DDAA4F" stroke="#2A2520" strokeWidth="2" />
      <path d="M12 10 L23 2 L34 10" fill="none" stroke="#2A2520" strokeWidth="2" strokeLinejoin="round" />
      <path d="M14.5 38 h17 M13 54 h20" stroke="#C9694E" strokeWidth="4" />
      <path d="M6 74 h34" stroke="#2A2520" strokeWidth="2" strokeLinecap="round" />
      <path d="M2 14 l8 2 M2 18 l8 -1" stroke="#DDAA4F" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function TopBar() {
  const [open, setOpen] = useState(false);
  const { sync } = useStore();
  const { logout } = useAuth();
  const syncText = sync === 'saved' ? 'Saved' : sync === 'saving' ? 'Saving…' : sync === 'offline' ? 'Offline: changes kept on this device' : 'Loading…';
  const now = new Date();
  return (
    <header className="topbar">
      <Link to="/" className="an logo"><LogoMark />Pharos</Link>
      <span className="mono" aria-live="polite" style={{ color: sync === 'offline' ? '#A9533C' : undefined }}>
        {now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' })} · {syncText}
      </span>
      <nav aria-label="Main" className="row" style={{ gap: 0 }}>
        <NavLink to="/" end className="nv">Shelf</NavLink>
        <NavLink to="/groups" className="nv">My groups</NavLink>
        <NavLink to="/friends" className="nv">Friends</NavLink>
        <button className="nv" onClick={() => setOpen(true)}>+ New project</button>
        <button className="nv" onClick={() => logout()}>Log out</button>
      </nav>
      {open && <NewProjectModal onClose={() => setOpen(false)} />}
    </header>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="an" style={{ fontSize: 26 }}>{title}</h2>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Ring({ pct, size = 44, fg = '#1E1D1B' }: { pct: number; size?: number; fg?: string }) {
  const sw = 6, r = (size - sw) / 2 - 1, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${pct} percent done`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={fg} strokeOpacity=".3" strokeWidth={sw} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={fg} strokeWidth={sw} strokeDasharray={`${(c * pct) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  );
}

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const { state, update, log } = useStore();
  const nav = useNavigate();
  const labels = allLabels(state.projects);
  const [name, setName] = useState('');
  const [label, setLabel] = useState('Learning');
  const [own, setOwn] = useState('');
  const [kind, setKind] = useState<'learning' | 'creative'>('learning');
  const [count, setCount] = useState(4);
  const chosen = (own.trim() || label).trim();
  const [tabs, setTabs] = useState<string[] | null>(null);
  const tabSet = tabs ?? defaultTabs(chosen);
  const create = () => {
    if (!name.trim()) return;
    const p = newProject(name.trim(), kind, chosen, labelStyle(chosen).bg, Math.max(0, Math.min(30, count)));
    p.tabs = tabSet;
    if (!tabSet.includes('modules')) p.units = [];
    update(s => { s.projects.push(p); log(s, `Created ${p.name}`, p.id); });
    onClose();
    nav(`/p/${p.id}`);
  };
  return (
    <Modal title="New project" onClose={onClose}>
      <label className="lbl"><span>1 · What is it called?</span><input className="field" autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && create()} placeholder="e.g. Python for Engineers" /></label>
      <div className="col" style={{ gap: 6 }}>
        <span className="mono" style={{ fontSize: 12 }}>2 · Label</span>
        <div className="row" role="radiogroup" aria-label="Label">
          {labels.map(l => {
            const st = labelStyle(l); const on = !own.trim() && sameName(l, label);
            return <button key={l} role="radio" aria-checked={on} className="lblpick" onClick={() => { setLabel(l); setOwn(''); setKind(sameName(l, 'Learning') ? 'learning' : 'creative'); }}
              style={{ background: st.bg, color: st.fg, outline: on ? '3px solid #1E1D1B' : 'none', outlineOffset: 2 }}>{l}</button>;
          })}
        </div>
        <input className="field" value={own} maxLength={24} onChange={e => setOwn(e.target.value)} placeholder="Or type your own label" />
      </div>
      <details className="more">
        <summary className="mono">Customise tabs, modules, stages</summary>
        <div className="col" style={{ marginTop: 10 }}>
          <span className="mono" style={{ fontSize: 12 }}>Tabs to use</span>
          <div className="chips">
            {TAB_DEFS.map(t => { const on = tabSet.includes(t.id); return <button key={t.id} type="button" className={`ob ${on ? 'on' : ''}`} aria-pressed={on} title={t.note} onClick={() => setTabs(on ? tabSet.filter(i => i !== t.id) : [...tabSet, t.id])}>{t.label({ kind })}</button>; })}
          </div>
          <div className="row">
            <button className={`ob ${kind === 'learning' ? 'on' : ''}`} onClick={() => setKind('learning')}>Modules</button>
            <button className={`ob ${kind === 'creative' ? 'on' : ''}`} onClick={() => setKind('creative')}>Stages</button>
          </div>
          <label className="lbl" style={{ width: 150 }}><span>How many</span><input className="field" type="number" min={0} max={30} value={count} onChange={e => setCount(Number(e.target.value))} /></label>
        </div>
      </details>
      <button className="btn" disabled={!name.trim()} onClick={create}>Create project</button>
    </Modal>
  );
}
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const STATUS_LABEL: Record<Status, string> = { todo: 'To do', doing: 'In progress', done: 'Done' };
const STATUS_COLOR: Record<Status, string> = { todo: '#5C564C', doing: '#C9694E', done: '#6E7D50' };
export function StatusPill({ status, onChange }: { status: Status; onChange?: (s: Status) => void }) {
  const next: Record<Status, Status> = { todo: 'doing', doing: 'done', done: 'todo' };
  const pill = <span className="pill" style={{ color: STATUS_COLOR[status] }}>{STATUS_LABEL[status]}</span>;
  if (!onChange) return pill;
  return (
    <button title="Click to change status" onClick={e => { e.stopPropagation(); onChange(next[status]); }} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer' }}>
      {pill}
    </button>
  );
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const timeAgo = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
