// One Durable Object per shared project. It keeps the project's Yjs document,
// relays changes between connected members and saves them to its own SQLite storage.
import { DurableObject } from 'cloudflare:workers';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
const CHUNK = 900_000;      // SQLite rows are limited to about 2 MB, so big updates are split
const COMPACT_EVERY = 150;  // merge stored updates into one snapshot now and then

interface Att { ids: number[] }

export class ProjectRoom extends DurableObject {
  private doc!: Y.Doc;
  private awareness!: awarenessProtocol.Awareness;
  private gid = 0;
  private stored = 0;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS ychunks (gid INTEGER NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (gid, idx))');
    this.init();
  }

  /** (Re)create the in-memory document from storage and wire it up. */
  private init() {
    this.gid = 0; this.stored = 0;
    this.doc = new Y.Doc();
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    // The awareness helper starts a timer that would stop this object from hibernating
    clearInterval((this.awareness as unknown as { _checkInterval: ReturnType<typeof setInterval> })._checkInterval);
    this.awareness.setLocalState(null);
    this.load();

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== 'load') this.persist(update);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, update);
      this.broadcast(encoding.toUint8Array(enc));
    });
    this.awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = added.concat(updated, removed);
      if (origin && typeof origin === 'object' && 'serializeAttachment' in (origin as object)) {
        const ws = origin as WebSocket;
        const att = (ws.deserializeAttachment() as Att | null) ?? { ids: [] };
        const ids = new Set(att.ids);
        added.forEach(i => ids.add(i)); removed.forEach(i => ids.delete(i));
        ws.serializeAttachment({ ids: [...ids] });
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed));
      this.broadcast(encoding.toUint8Array(enc));
    });
  }

  private load() {
    const rows = this.ctx.storage.sql.exec('SELECT gid, idx, data FROM ychunks ORDER BY gid, idx').toArray() as { gid: number; idx: number; data: ArrayBuffer }[];
    const groups = new Map<number, Uint8Array[]>();
    for (const r of rows) {
      const g = groups.get(r.gid) ?? []; g.push(new Uint8Array(r.data)); groups.set(r.gid, g);
      this.gid = Math.max(this.gid, r.gid);
    }
    this.stored = groups.size;
    this.doc.transact(() => {
      for (const parts of groups.values()) {
        const total = parts.reduce((n, p) => n + p.length, 0);
        const all = new Uint8Array(total); let o = 0;
        for (const p of parts) { all.set(p, o); o += p.length; }
        Y.applyUpdate(this.doc, all);
      }
    }, 'load');
  }

  private persist(update: Uint8Array) {
    const sql = this.ctx.storage.sql;
    this.ctx.storage.transactionSync(() => {
      const gid = ++this.gid;
      for (let i = 0, k = 0; i < update.length; i += CHUNK, k++) sql.exec('INSERT INTO ychunks (gid, idx, data) VALUES (?, ?, ?)', gid, k, update.slice(i, i + CHUNK));
      this.stored++;
      if (this.stored >= COMPACT_EVERY) {
        const full = Y.encodeStateAsUpdate(this.doc);
        sql.exec('DELETE FROM ychunks');
        const g2 = ++this.gid;
        for (let i = 0, k = 0; i < full.length; i += CHUNK, k++) sql.exec('INSERT INTO ychunks (gid, idx, data) VALUES (?, ?, ?)', g2, k, full.slice(i, i + CHUNK));
        this.stored = 1;
      }
    });
  }

  private broadcast(msg: Uint8Array) {
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* closed */ } }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/purge') {
      for (const ws of this.ctx.getWebSockets()) { try { ws.close(4403, 'Project is no longer shared'); } catch { /* closed */ } }
      await this.ctx.storage.deleteAll();
      this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS ychunks (gid INTEGER NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (gid, idx))');
      this.doc.destroy();
      this.init(); // start from an empty document
      return new Response('ok');
    }
    if (req.headers.get('upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ids: [] } satisfies Att);

    const hello = encoding.createEncoder();
    encoding.writeVarUint(hello, MSG_SYNC);
    syncProtocol.writeSyncStep1(hello, this.doc);
    server.send(encoding.toUint8Array(hello));
    const ids = [...this.awareness.getStates().keys()];
    if (ids.length) {
      const a = encoding.createEncoder();
      encoding.writeVarUint(a, MSG_AWARENESS);
      encoding.writeVarUint8Array(a, awarenessProtocol.encodeAwarenessUpdate(this.awareness, ids));
      server.send(encoding.toUint8Array(a));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message === 'string') return;
    try {
      const dec = decoding.createDecoder(new Uint8Array(message));
      const type = decoding.readVarUint(dec);
      if (type === MSG_SYNC) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MSG_SYNC);
        syncProtocol.readSyncMessage(dec, enc, this.doc, ws);
        if (encoding.length(enc) > 1) ws.send(encoding.toUint8Array(enc));
      } else if (type === MSG_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(dec), ws);
      }
    } catch (e) { console.error('room message error', e); }
  }

  webSocketClose(ws: WebSocket) { this.drop(ws); }
  webSocketError(ws: WebSocket) { this.drop(ws); }
  private drop(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Att | null;
    if (att?.ids.length) awarenessProtocol.removeAwarenessStates(this.awareness, att.ids, null);
    try { ws.close(); } catch { /* already closed */ }
  }
}
