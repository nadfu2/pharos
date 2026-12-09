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
export interface Unit { id: string; title: string; status: Status; due?: string; blocks: Block[] }
export interface CalEvent { id: string; date: string; time?: string; title: string; color?: string }
export interface FileMeta { id: string; name: string; size: number; type: string; added: number; folder: string }
export interface Message { id: string; author: string; text: string; at: number }
export interface Reflection { id: string; date: string; title: string; text: string; mood: string; unitId?: string }
export interface CheckItem { id: string; text: string; done: boolean }
export interface Mini {
  id: string; kind: 'code' | 'build'; title: string; status: Status; notes: string;
  repo?: string; site?: string; code?: string; checklist: CheckItem[];
}
export interface Snippet { id: string; name: string; lang: 'python' | 'javascript' | 'text'; code: string }
export interface Doc { id: string; title: string; html: string; updated: number }
export interface Project {
  id: string; name: string; kind: 'learning' | 'creative'; category: string; color: string;
  description: string; finished: boolean; created: number; collaborators: string[];
  units: Unit[]; events: CalEvent[]; files: FileMeta[]; messages: Message[];
  reflections: Reflection[]; minis: Mini[]; snippets: Snippet[]; docs: Doc[];
}
export interface Todo { id: string; text: string; done: boolean; date: string; projectId?: string }
export interface Goal { id: string; text: string; done: boolean }
export interface Friend { id: string; name: string; color: string; note: string }
export interface Activity { id: string; text: string; at: number; projectId?: string }
export interface Profile { name: string; tagline: string; city: string }
export interface State {
  version: 1; profile: Profile; projects: Project[]; todos: Todo[]; goals: Goal[];
  friends: Friend[]; activity: Activity[]; seenActivity: number;
}

export const PALETTE = {
  ink: '#2A2520', cream: '#FBF7EF', bg: '#F3EDE1', slate: '#6B84B0', rust: '#C9694E',
  ochre: '#DDAA4F', sage: '#93A174', blush: '#E2A99B', slateTint: '#DCE3EE',
};
export const FOLDER_COLORS = [PALETTE.slate, PALETTE.rust, PALETTE.ochre, PALETTE.blush, PALETTE.sage];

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

const KEY = 'pharos:v1';

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch { /* storage unavailable or corrupt: fall back to sample data */ }
  return seed();
}

interface Ctx {
  state: State;
  /** Mutate a copy of the state; it is saved automatically. */
  update: (fn: (s: State) => void) => void;
  log: (s: State, text: string, projectId?: string) => void;
  reset: (blank: boolean) => void;
}
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; }
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota or private mode */ }
  }, [state]);
  const update = (fn: (s: State) => void) =>
    setState(prev => { const next = structuredClone(prev); fn(next); return next; });
  const log = (s: State, text: string, projectId?: string) => {
    s.activity.unshift({ id: uid(), text, at: Date.now(), projectId });
    s.activity = s.activity.slice(0, 200);
  };
  const reset = (blank: boolean) => {
    const base = seed();
    if (blank) {
      setState({ ...base, projects: [], todos: [], goals: [], friends: [], activity: [], seenActivity: Date.now() });
    } else setState(base);
  };
  return <StoreCtx.Provider value={{ state, update, log, reset }}>{children}</StoreCtx.Provider>;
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
