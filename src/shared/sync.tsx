// Keeps shared projects in sync. Each shared project has a live "room" (a Yjs
// document held by a Durable Object). Project fields, lists (tasks, events, chat…)
// and document text all live in the room, so everyone sees changes as they happen.
import { useEffect, useRef } from 'react';
import { Editor, getSchema } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { FOLDER_COLORS, newProject, useStore, type Project, type State } from '../store';
import { docExtensions } from '../doc/schema';

/** Plain fields saved one by one. */
const META = ['name', 'kind', 'category', 'color', 'description', 'finished', 'created', 'archived', 'tabs', 'sprint', 'tint', 'channels', 'voice'] as const;
/** Lists saved item by item (by id), so two people adding items at once both keep theirs. Files stay on each device. */
const COLLS = ['units', 'events', 'messages', 'reflections', 'minis', 'snippets', 'links', 'roadmap', 'releases', 'dev'] as const;

type AnyItem = { id: string } & Record<string, unknown>;
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface Room { doc: Y.Doc; provider: WebsocketProvider }
const rooms = new Map<string, Room>();
export const getRoom = (pid: string) => rooms.get(pid);

export const fragmentName = (docId: string) => `doc:${docId}`;
export const commentsMap = (doc: Y.Doc) => doc.getMap<Record<string, unknown>>('comments');

/** Turn a document's saved HTML into shared text. Used once, when a document first enters a room. */
export function seedDoc(doc: Y.Doc, docId: string, html: string) {
  if (!html.trim()) return;
  const frag = doc.getXmlFragment(fragmentName(docId));
  if (frag.length > 0) return;
  const exts = docExtensions();
  const ed = new Editor({ extensions: exts, content: html, element: document.createElement('div') });
  try { prosemirrorJSONToYXmlFragment(getSchema(exts), ed.getJSON(), frag); } finally { ed.destroy(); }
}

/** Write the difference between two versions of a project into the room. */
export function writeDiff(ydoc: Y.Doc, prev: Project | null, next: Project) {
  ydoc.transact(() => {
    const meta = ydoc.getMap('meta');
    for (const k of META) {
      const a = prev ? (prev as any)[k] : undefined, b = (next as any)[k];
      if (prev && same(a, b)) continue;
      if (b === undefined) meta.delete(k); else meta.set(k, clone(b));
    }
    for (const k of COLLS) {
      const m = ydoc.getMap<unknown>(k);
      const before = new Map<string, { item: AnyItem; i: number }>();
      ((prev ? (prev as any)[k] : []) as AnyItem[] | undefined)?.forEach((it, i) => before.set(it.id, { item: it, i }));
      const arr = ((next as any)[k] ?? []) as AnyItem[];
      const seen = new Set<string>();
      arr.forEach((it, i) => {
        if (!it || typeof it.id !== 'string') return;
        seen.add(it.id);
        const old = before.get(it.id);
        if (!old || old.i !== i || !same(old.item, it)) m.set(it.id, { ...clone(it), __o: i });
      });
      for (const id of before.keys()) if (!seen.has(id)) m.delete(id);
    }
    const docs = ydoc.getMap<Record<string, unknown>>('docs');
    const before = new Map((prev?.docs ?? []).map(d => [d.id, d]));
    next.docs.forEach((d, i) => {
      const old = before.get(d.id);
      if (!old || old.title !== d.title || !same(old.page, d.page) || (prev && prev.docs.findIndex(x => x.id === d.id) !== i)) {
        docs.set(d.id, { id: d.id, title: d.title, page: clone(d.page) ?? null, __o: i });
      }
      if (!old && d.html) seedDoc(ydoc, d.id, d.html);
    });
    for (const id of before.keys()) if (!next.docs.some(d => d.id === id)) docs.delete(id);
  }, 'local');
}

/** Build a project from the room's contents. `base` supplies anything the room does not hold. */
export function readProject(ydoc: Y.Doc, base: Project): Project {
  const out: Project = { ...base };
  const meta = ydoc.getMap('meta');
  for (const k of META) { if (meta.has(k)) (out as any)[k] = clone(meta.get(k)); else if (k === 'archived' || k === 'tabs' || k === 'sprint' || k === 'tint' || k === 'channels' || k === 'voice') delete (out as any)[k]; }
  for (const k of COLLS) {
    const items = [...ydoc.getMap<AnyItem & { __o?: number }>(k).values()]
      .sort((a, b) => (a.__o ?? 0) - (b.__o ?? 0) || (a.id < b.id ? -1 : 1))
      .map(({ __o, ...rest }) => clone(rest) as unknown);
    (out as any)[k] = items;
  }
  const cache = new Map(base.docs.map(d => [d.id, d]));
  out.docs = [...ydoc.getMap<Record<string, any>>('docs').values()]
    .sort((a, b) => (a.__o ?? 0) - (b.__o ?? 0) || (a.id < b.id ? -1 : 1))
    .map(d => {
      const old = cache.get(d.id);
      return { id: d.id, title: d.title ?? '', html: old?.html ?? '', updated: old?.updated ?? Date.now(), ...(d.page ? { page: d.page } : {}) };
    });
  return out;
}

const hasData = (ydoc: Y.Doc) => ydoc.getMap('meta').has('created');
const wsBase = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms`;

interface ServerProject { id: string; name: string; mine: boolean; members: { userId: string; name: string; username: string | null }[] }

/** Share a project: register it on the server and start syncing it. */
export async function shareProject(projectId: string, name: string): Promise<string | null> {
  try {
    const r = await fetch('/api/shared', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId, name }) });
    if (!r.ok) return (await r.json().catch(() => null))?.error || 'Could not share this project.';
    return null;
  } catch { return 'Could not reach the server. Check your connection and try again.'; }
}

export async function sharedApi(path: string, data: unknown): Promise<string | null> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (!r.ok) return (await r.json().catch(() => null))?.error || 'Something went wrong.';
    return null;
  } catch { return 'Could not reach the server. Check your connection and try again.'; }
}

/** Mount once, inside the store. Connects every shared project and keeps state and rooms in step. */
export function SharedSync({ myId }: { myId: string }) {
  const { state, update } = useStore();
  const latest = useRef<State>(state); latest.current = state;
  const shadow = useRef(new Map<string, Project>());   // what the room had the last time we looked
  const ready = useRef(new Set<string>());             // rooms that have finished their first sync
  const upd = useRef(update); upd.current = update;

  const flush = () => {
    for (const p of latest.current.projects) {
      const r = rooms.get(p.id); const prev = shadow.current.get(p.id);
      if (!p.shared || !r || !prev || !ready.current.has(p.id)) continue;
      if (!same(prev, p)) { writeDiff(r.doc, prev, p); shadow.current.set(p.id, clone(p)); }
    }
  };
  // Local edits → room
  useEffect(() => { flush(); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const pullRoom = (pid: string) => {
    const r = rooms.get(pid); if (!r || !hasData(r.doc)) return;
    flush();
    const cur = latest.current.projects.find(p => p.id === pid); if (!cur) return;
    const next = readProject(r.doc, cur);
    if (same(next, cur)) { shadow.current.set(pid, clone(next)); return; }
    shadow.current.set(pid, clone(next));
    upd.current(s => { const i = s.projects.findIndex(p => p.id === pid); if (i >= 0) s.projects[i] = next; });
  };

  const connect = (pid: string) => {
    if (rooms.has(pid)) return;
    const doc = new Y.Doc();
    const provider = new WebsocketProvider(wsBase(), pid, doc, { connect: true });
    rooms.set(pid, { doc, provider });
    const onChange = (_e: unknown, txn: Y.Transaction) => { if (txn.origin !== 'local' && ready.current.has(pid)) pullRoom(pid); };
    for (const k of ['meta', ...COLLS, 'docs']) doc.getMap(k).observeDeep(onChange);
    provider.on('sync', (isSynced: boolean) => {
      if (!isSynced) return;
      const p = latest.current.projects.find(x => x.id === pid); if (!p) return;
      if (!hasData(doc)) {
        // Brand new room: the owner puts the project in it
        if (p.shared?.owner) { writeDiff(doc, null, p); shadow.current.set(pid, clone(p)); ready.current.add(pid); }
        return;
      }
      ready.current.add(pid); pullRoom(pid);
    });
    // If the owner's seed arrives later for a member who joined at the same moment
    doc.getMap('meta').observe(() => { if (!ready.current.has(pid) && hasData(doc) && provider.synced) { ready.current.add(pid); pullRoom(pid); } });
  };

  const disconnect = (pid: string) => {
    const r = rooms.get(pid); if (!r) return;
    r.provider.destroy(); r.doc.destroy(); rooms.delete(pid); ready.current.delete(pid); shadow.current.delete(pid);
  };

  // Which projects are shared with me, who is in them, and which ones I lost access to
  const refresh = async () => {
    let list: ServerProject[];
    try {
      const r = await fetch('/api/shared'); if (!r.ok) return;
      list = (await r.json()).projects as ServerProject[];
    } catch { return; }
    const ids = new Set(list.map(x => x.id));
    upd.current(s => {
      for (const sp of list) {
        const members = sp.members;
        const others = members.filter(m => m.userId !== myId).map(m => m.name || m.username || 'Friend');
        let p = s.projects.find(x => x.id === sp.id);
        if (!p) {
          p = newProject(sp.name, 'learning', '', FOLDER_COLORS[s.projects.length % FOLDER_COLORS.length], s.projects.length);
          p.id = sp.id; s.projects.push(p);
        }
        if (!same(p.shared, { owner: sp.mine, members }) || !same(p.collaborators, others)) {
          p.shared = { owner: sp.mine, members }; p.collaborators = others;
        }
      }
      // Projects that were shared with me but no longer are: drop my copy
      for (const p of s.projects) if (p.shared?.owner && !ids.has(p.id)) delete p.shared; // I stopped sharing: it stays mine
      s.projects = s.projects.filter(p => !p.shared || ids.has(p.id));
    });
    for (const sp of list) connect(sp.id);
    for (const pid of [...rooms.keys()]) if (!ids.has(pid)) disconnect(pid);
  };

  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 30_000);
    const f = () => refresh();
    window.addEventListener('focus', f);
    window.addEventListener('pharos:refresh-shared', f);
    return () => {
      window.clearInterval(t); window.removeEventListener('focus', f); window.removeEventListener('pharos:refresh-shared', f);
      for (const pid of [...rooms.keys()]) disconnect(pid);
    };
  }, [myId]); // eslint-disable-line react-hooks/exhaustive-deps

  // When I share a project from this device it appears in my state before the server knows: connect it then
  const sharedKey = state.projects.filter(p => p.shared).map(p => p.id).join(',');
  useEffect(() => { for (const p of latest.current.projects) if (p.shared) connect(p.id); }, [sharedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export const refreshShared = () => window.dispatchEvent(new Event('pharos:refresh-shared'));
