import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { FOLDER_COLORS, newProject, useStore, type Status } from './store';
import { useAuth } from './auth';

export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size * 30 / 22} viewBox="0 0 22 30" aria-hidden="true">
      <path d="M8 9 L14 9 L16 28 L6 28 Z" fill="none" stroke="#2A2520" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M7 4 h8 v5 h-8 Z" fill="#DDAA4F" stroke="#2A2520" strokeWidth="1.8" />
      <path d="M11 1 v3" stroke="#2A2520" strokeWidth="1.8" />
      <path d="M7.5 15 h7 M7 21 h8" stroke="#C9694E" strokeWidth="2" />
      <path d="M3 28 h16" stroke="#2A2520" strokeWidth="1.8" strokeLinecap="round" />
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
        <NavLink to="/" end className="nv">Home</NavLink>
        <NavLink to="/friends" className="nv">Friends</NavLink>
        <button className="nv" onClick={() => setOpen(true)}>+ New folder</button>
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

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const { update, log } = useStore();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'learning' | 'creative'>('learning');
  const [category, setCategory] = useState('Course');
  const [color, setColor] = useState(FOLDER_COLORS[0]);
  const [count, setCount] = useState(4);
  const create = () => {
    if (!name.trim()) return;
    const p = newProject(name.trim(), kind, category.trim() || 'Project', color, Math.max(0, Math.min(30, count)));
    update(s => { s.projects.push(p); log(s, `Created ${p.name}`, p.id); });
    onClose();
    nav(`/p/${p.id}`);
  };
  return (
    <Modal title="New folder" onClose={onClose}>
      <label className="lbl"><span>Name</span><input className="field" autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && create()} placeholder="e.g. Python for Engineers" /></label>
      <div className="lbl" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="mono" style={{ fontSize: 12 }}>Type</span>
        <div className="row">
          <button className={`ob ${kind === 'learning' ? 'on' : ''}`} onClick={() => setKind('learning')}>Learning · modules</button>
          <button className={`ob ${kind === 'creative' ? 'on' : ''}`} onClick={() => setKind('creative')}>Creative · stages</button>
        </div>
      </div>
      <div className="row">
        <label className="lbl grow"><span>Label</span><input className="field" value={category} onChange={e => setCategory(e.target.value)} /></label>
        <label className="lbl" style={{ width: 150 }}><span>{kind === 'learning' ? 'Modules' : 'Stages'}</span><input className="field" type="number" min={0} max={30} value={count} onChange={e => setCount(Number(e.target.value))} /></label>
      </div>
      <div className="col" style={{ gap: 6 }}>
        <span className="mono" style={{ fontSize: 12 }}>Colour</span>
        <div className="row">
          {FOLDER_COLORS.map(c => (
            <button key={c} aria-label={`Colour ${c}`} onClick={() => setColor(c)}
              style={{ width: 34, height: 34, borderRadius: 6, background: c, border: color === c ? '3px solid #2A2520' : '1.5px solid #2A2520', cursor: 'pointer' }} />
          ))}
        </div>
      </div>
      <button className="btn" disabled={!name.trim()} onClick={create}>Create folder</button>
    </Modal>
  );
}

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
