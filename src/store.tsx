import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { seed } from './seed';

export type Status = 'todo' | 'doing' | 'done';

export interface PlanData { concepts: string[]; examples: string[]; outcome: string }
export interface TableData { columns: string[]; rows: string[][] }
export interface LinkItem { id: string; label: string; url: string }
export interface Block {
  id: string;
  type: 'plan' | 'table' | 'links' | 'note';
  title?: string;
  plan?: PlanData;
  table?: TableData;
  links?: LinkItem[];
  text?: string;
}
export interface Unit { id: string; title: string; status: Status; start?: string; due?: string; blocks: Block[] }
export interface CalEvent { id: string; date: string; time?: string; title: string; color?: string }
export interface FileMeta { id: string; name: string; size: number; type: string; added: number; folder: string }
export interface Attachment { id: string; name: string; size: number; type: string }
export interface Message { id: string; author: string; text: string; at: number; channel?: string; files?: Attachment[] }
export interface Reflection { id: string; date: string; title: string; text: string; mood: string; unitId?: string }
export interface CheckItem { id: string; text: string; done: boolean }
export interface Mini {
  id: string; kind: 'code' | 'build'; title: string; status: Status; notes: string;
  repo?: string; site?: string; code?: string; checklist: CheckItem[];
}
export interface Snippet { id: string; name: string; lang: 'python' | 'javascript' | 'text'; code: string }
export interface PageSetup {
  size: 'a4' | 'letter' | 'legal' | 'a5'; landscape: boolean;
  /** margins in cm */ top: number; right: number; bottom: number; left: number;
  cols: number; header: string; footer: string; numbers: boolean;
  /** default font stack name and size in pt */ font: string; fontSize: number;
}
export const DEFAULT_PAGE: PageSetup = { size: 'a4', landscape: false, top: 2.54, right: 2.54, bottom: 2.54, left: 2.54, cols: 1, header: '', footer: '', numbers: false, font: 'Inter', fontSize: 12 };
export interface Doc { id: string; title: string; html: string; updated: number; page?: Partial<PageSetup> }
export interface PinLink { id: string; title: string; url: string; kind: 'web' | 'app' | 'repo' | 'doc' }
export interface RoadItem { id: string; title: string; lane: 'now' | 'next' | 'later' }
export interface Release { id: string; name: string; date?: string; done: boolean }
export interface DevItem { id: string; title: string; kind: 'task' | 'bug'; points: number; done: boolean; doneAt?: string }
export interface Project {
  id: string; name: string; kind: 'learning' | 'creative'; category: string; color: string;
  description: string; finished: boolean; created: number; collaborators: string[];
  /** Archived projects are hidden from the shelf and groups until restored. */
  archived?: boolean;
  /** Which optional tabs this project shows. Missing means the original set. */
  tabs?: string[];
  links?: PinLink[]; roadmap?: RoadItem[]; releases?: Release[]; dev?: DevItem[];
  sprint?: { name: string; start: string; end: string };
  /** Folder colour chosen by hand. Missing means the colour follows the label. */
  tint?: string;
  /** Chat channels for this project's group. Missing means just "general". */
  channels?: string[];
  /** Voice channels, shown beside the text channels. */
  voice?: string[];
  /** Present when this project is shared with friends and kept in sync live. */
  shared?: { owner: boolean; members: { userId: string; name: string; username: string | null }[] };
  units: Unit[]; events: CalEvent[]; files: FileMeta[]; messages: Message[];
  reflections: Reflection[]; minis: Mini[]; snippets: Snippet[]; docs: Doc[];
}
export interface Todo { id: string; text: string; done: boolean; date: string; projectId?: string }
export interface Goal { id: string; text: string; done: boolean }
export interface Friend { id: string; name: string; color: string; note: string }
export interface Activity { id: string; text: string; at: number; projectId?: string }
export interface Profile { name: string; tagline: string; city: string; username?: string }
export interface State {
  version: 1; profile: Profile; projects: Project[]; todos: Todo[]; goals: Goal[];
  friends: Friend[]; activity: Activity[]; seenActivity: number;
}

export const PALETTE = {
  ink: '#2A2520', cream: '#FBF7EF', bg: '#F3EDE1', slate: '#6B84B0', rust: '#C9694E',
  ochre: '#DDAA4F', sage: '#93A174', blush: '#E2A99B', slateTint: '#DCE3EE',
};
export const FOLDER_COLORS = [PALETTE.slate, PALETTE.rust, PALETTE.ochre, PALETTE.blush, PALETTE.sage];

/** A project's label (Learning, Creative, Company…) is stored in `category`. */
export const LABEL_PRESETS: Record<string, { bg: string; fg: string }> = {
  Learning: { bg: '#6F705A', fg: '#F1EBDC' }, Creative: { bg: '#D9CDB4', fg: '#1E1D1B' },
  Company: { bg: '#8C95A6', fg: '#1E1D1B' }, Personal: { bg: '#7A4E2B', fg: '#F1EBDC' },
};
const LABEL_EXTRA = [{ bg: '#C9694E', fg: '#F1EBDC' }, { bg: '#D9A441', fg: '#1E1D1B' }, { bg: '#93A174', fg: '#1E1D1B' }, { bg: '#E2A99B', fg: '#1E1D1B' }];
export const projectLabel = (p: Project) => p.category?.trim() || 'Unlabelled';
export const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export function labelStyle(name: string) {
  const k = Object.keys(LABEL_PRESETS).find(x => sameLabel(x, name));
  if (k) return LABEL_PRESETS[k];
  let h = 0; for (const c of name.trim().toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return LABEL_EXTRA[h % LABEL_EXTRA.length];
}
/** Colours offered for a folder, matching the shelf. */
export const TINTS = ['#6F705A', '#D9CDB4', '#8C95A6', '#7A4E2B', '#C9694E', '#D9A441', '#93A174', '#E2A99B'];
/** Folder colours: the hand-picked tint if there is one, otherwise the label's. */
export function folderStyle(p: Project) {
  if (!p.tint) return labelStyle(projectLabel(p));
  const n = parseInt(p.tint.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return { bg: p.tint, fg: lum > 0.55 ? '#1E1D1B' : '#F1EBDC' };
}

/** Every label in use, presets first. */
export function allLabels(projects: Project[]) {
  const out: string[] = [];
  for (const n of [...Object.keys(LABEL_PRESETS), ...projects.map(projectLabel)]) if (!out.some(x => sameLabel(x, n))) out.push(n);
  return out;
}
export const TAB_DEFS: { id: string; label: (p: { kind: string }) => string; note: string }[] = [
  { id: 'modules', label: p => (p.kind === 'learning' ? 'Modules' : 'Stages'), note: 'Break the work into parts' },
  { id: 'timeline', label: () => 'Timeline', note: 'Gantt chart of dates' },
  { id: 'planner', label: () => 'Planner', note: 'Calendar and events' },
  { id: 'files', label: () => 'Files', note: 'Keep documents together' },
  { id: 'links', label: () => 'Links', note: 'Pin web pages and apps' },
  { id: 'roadmap', label: () => 'Roadmap', note: 'Now, next, later and releases' },
  { id: 'sprint', label: () => 'Sprint', note: 'Tasks, bugs and burndown' },
  { id: 'mini', label: () => 'Mini projects', note: 'Small builds along the way' },
  { id: 'reflections', label: () => 'Reflections', note: 'Notes on how it is going' },
  { id: 'code', label: () => 'Code', note: 'Snippets you can run' },
  { id: 'doc', label: () => 'Docs', note: 'Write documents' },
];
const LEGACY_TABS = ['modules', 'timeline', 'planner', 'files', 'links', 'mini', 'reflections', 'code', 'doc'];
export function defaultTabs(label: string): string[] {
  const l = label.trim().toLowerCase();
  if (l === 'company') return ['timeline', 'roadmap', 'sprint', 'links', 'files', 'doc'];
  if (l === 'personal') return ['modules', 'planner', 'files', 'links'];
  if (l === 'creative') return ['modules', 'timeline', 'files', 'links', 'doc'];
  return ['modules', 'timeline', 'planner', 'files', 'mini', 'code', 'doc'];
}
export const tabsOf = (p: Project) => TAB_DEFS.map(t => t.id).filter(id => (p.tabs ?? LEGACY_TABS).includes(id));
export const hasTab = (p: Project, id: string) => tabsOf(p).includes(id);

export const channelsOf = (p: Project) => (p.channels && p.channels.length ? p.channels : ['general']);

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Local date as YYYY-MM-DD (not UTC, so late-evening dates stay correct). */
export const ymd = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

export function progress(p: Project) {
  if (!p.units.length) return 0;
  const score = p.units.reduce((a, u) => a + (u.status === 'done' ? 1 : u.status === 'doing' ? 0.5 : 0), 0);
  return Math.round((score / p.units.length) * 100);
}
export const unitWord = (p: Project) => (p.kind === 'learning' ? 'Module' : 'Stage');

export function newProject(name: string, kind: Project['kind'], category: string, color: string, count: number): Project {
  const word = kind === 'learning' ? 'Module' : 'Stage';
  return {
    id: uid(), name, kind, category, color, description: '', finished: false, created: Date.now(), collaborators: [],
    units: Array.from({ length: count }, (_, i) => ({ id: uid(), title: `${word} ${i + 1}`, status: 'todo' as Status, blocks: [] })),
    events: [], files: [], messages: [], reflections: [], minis: [], snippets: [], docs: [],
  };
}

export const emptyState = (profile: Profile): State => ({
  version: 1, profile, projects: [], todos: [], goals: [], friends: [], activity: [], seenActivity: Date.now(),
});

type Sync = 'loading' | 'saved' | 'saving' | 'offline';

interface Ctx {
  state: State;
  /** Mutate a copy of the state; it is saved automatically. */
  update: (fn: (s: State) => void) => void;
  log: (s: State, text: string, projectId?: string) => void;
  reset: (blank: boolean) => void;
  sync: Sync;
}
const StoreCtx = createContext<Ctx | null>(null);

const cacheKey = (userId: string) => `pharos:v1:${userId}`;

/**
 * Holds the signed-in user's data. It paints from a local cache straight away,
 * loads the saved copy from the server, then saves changes back (debounced).
 */
export function StoreProvider({ userId, profile, children }: { userId: string; profile: Profile; children: ReactNode }) {
  const [state, setState] = useState<State | null>(() => {
    try { const raw = localStorage.getItem(cacheKey(userId)); if (raw) return JSON.parse(raw) as State; } catch { /* no cache yet */ }
    return null;
  });
  const [sync, setSync] = useState<Sync>('loading');
  const loaded = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<State | null>(state);

  // Load the saved copy
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch('/api/state');
        if (!r.ok) throw new Error(String(r.status));
        const { data } = await r.json() as { data: State | null };
        if (cancelled) return;
        const next = data ? { ...data, profile: { ...data.profile, ...profile } } : emptyState(profile);
        latest.current = next; fromServer.current = next; loaded.current = true;
        setState(next); setSync('saved');
      } catch {
        if (cancelled) return;
        loaded.current = false;
        setSync('offline');
        if (!latest.current) { const next = emptyState(profile); latest.current = next; setState(next); }
      }
    })();
    return () => { cancelled = true; };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const push = async (s: State) => {
    setSync('saving');
    try {
      const r = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: s }) });
      if (!r.ok) throw new Error(String(r.status));
      setSync('saved');
    } catch { setSync('offline'); }
  };

  // Pure updater: React may run it twice in development, so no side effects in here.
  const update = (fn: (s: State) => void) => setState(prev => { const next = structuredClone(prev as State); fn(next); return next; });

  // Whenever the data changes: refresh the local cache and queue a save
  const fromServer = useRef<State | null>(null);
  useEffect(() => {
    if (!state) return;
    latest.current = state;
    if (state === fromServer.current) return;
    try { localStorage.setItem(cacheKey(userId), JSON.stringify(state)); } catch { /* quota or private mode */ }
    if (!loaded.current) return;
    setSync('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; push(state); }, 1200);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Try again if a save failed, and flush pending changes when the tab is closed
  useEffect(() => {
    const retry = () => { if (latest.current && loaded.current) push(latest.current); };
    const hide = () => {
      if (document.visibilityState === 'hidden' && timer.current && latest.current && loaded.current) {
        window.clearTimeout(timer.current); timer.current = undefined;
        fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: latest.current }), keepalive: true }).catch(() => {});
      }
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('online', retry); document.removeEventListener('visibilitychange', hide); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const log = (s: State, text: string, projectId?: string) => {
    s.activity.unshift({ id: uid(), text, at: Date.now(), projectId });
    s.activity = s.activity.slice(0, 200);
  };
  const reset = (blank: boolean) => {
    const profile = latest.current?.profile ?? { name: '', tagline: '', city: '' };
    setState(blank ? emptyState(profile) : { ...seed(), profile });
  };

  if (!state) return <div className="empty" style={{ margin: 40 }}>Loading your shelf…</div>;
  return <StoreCtx.Provider value={{ state, update, log, reset, sync }}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore outside provider');
  return c;
}

export function useProject(pid?: string) {
  const { state, update, log } = useStore();
  const project = state.projects.find(p => p.id === pid);
  const updateProject = (fn: (p: Project, s: State) => void) =>
    update(s => { const p = s.projects.find(x => x.id === pid); if (p) fn(p, s); });
  return { project, updateProject, log, state };
}
