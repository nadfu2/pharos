// Pharos API: accounts, sessions and per-user saved data on Cloudflare D1.
// Routes under /api/* run this Worker first; everything else is the static app.

export { ProjectRoom } from './room';

interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
}

const COOKIE = 'pharos_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const PBKDF2_ITERATIONS = 100_000; // Workers' WebCrypto caps PBKDF2 at 100,000
const MAX_STATE_BYTES = 1_500_000; // D1 rows are limited to about 2 MB
const MAX_FAILS = 5;
const LOCK_SECONDS = 15 * 60;

const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const err = (status: number, message: string, extra: Record<string, string> = {}) => json({ error: message }, status, extra);

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; bytes.forEach(b => (s += String.fromCharCode(b)));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = (buf: Uint8Array) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

async function hashPassword(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}
function safeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const sha256hex = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

function readCookie(req: Request, name: string) {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
const cookieHeader = (token: string, maxAge: number) =>
  `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

async function startSession(env: Env, userId: string) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256hex(token), userId, now() + SESSION_SECONDS).run();
  // Tidy up expired sessions now and then
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()).run();
  return cookieHeader(token, SESSION_SECONDS);
}

async function currentUser(req: Request, env: Env) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256hex(token), now()).first<{ id: string; email: string }>();
}

async function getProfile(env: Env, userId: string) {
  const p = await env.DB.prepare('SELECT name, username, bio, city, setup_done FROM profiles WHERE user_id = ?')
    .bind(userId).first<{ name: string; username: string | null; bio: string; city: string; setup_done: number }>();
  return p ? { name: p.name, username: p.username, bio: p.bio, city: p.city, setupDone: !!p.setup_done } : null;
}

async function body<T>(req: Request): Promise<T | null> {
  if (!(req.headers.get('content-type') || '').includes('application/json')) return null;
  try { return (await req.json()) as T; } catch { return null; }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_]{3,20}$/i;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');


async function areFriends(env: Env, a: string, b: string) {
  const row = await env.DB.prepare(
    `SELECT id FROM friendships WHERE status = 'accepted' AND ((requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1))`,
  ).bind(a, b).first();
  return !!row;
}
const MAX_DM = 2000;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    // CSRF guard: state-changing requests must come from this site
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.get('origin');
      if (!origin || new URL(origin).host !== url.host) return err(403, 'Bad origin');
    }

    try {
      const route = `${req.method} ${url.pathname}`;

      if (route === 'POST /api/signup') {
        const b = await body<{ email?: string; password?: string }>(req);
        const email = str(b?.email, 254).toLowerCase();
        const password = typeof b?.password === 'string' ? b.password : '';
        if (!EMAIL_RE.test(email)) return err(400, 'Enter a valid email address.');
        if (password.length < 8) return err(400, 'Use at least 8 characters for your password.');
        if (password.length > 200) return err(400, 'That password is too long.');
        const taken = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
        if (taken) return err(409, 'An account with that email already exists. Try logging in.');
        const id = crypto.randomUUID();
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const hash = await hashPassword(password, salt, PBKDF2_ITERATIONS);
        await env.DB.batch([
          env.DB.prepare('INSERT INTO users (id, email, pass_hash, salt, iterations, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(id, email, b64(hash), b64(salt), PBKDF2_ITERATIONS, now()),
          env.DB.prepare('INSERT INTO profiles (user_id) VALUES (?)').bind(id),
        ]);
        const cookie = await startSession(env, id);
        return json({ user: { id, email }, profile: await getProfile(env, id) }, 201, { 'set-cookie': cookie });
      }

      if (route === 'POST /api/login') {
        const b = await body<{ email?: string; password?: string }>(req);
        const email = str(b?.email, 254).toLowerCase();
        const password = typeof b?.password === 'string' ? b.password.slice(0, 200) : '';
        const bad = () => err(401, 'Wrong email or password.');
        const u = await env.DB.prepare('SELECT id, pass_hash, salt, iterations, failed_logins, locked_until FROM users WHERE email = ?')
          .bind(email).first<{ id: string; pass_hash: string; salt: string; iterations: number; failed_logins: number; locked_until: number }>();
        if (!u) {
          // Do equivalent work so timing doesn't reveal which emails exist
          await hashPassword(password, new Uint8Array(16), PBKDF2_ITERATIONS);
          return bad();
        }
        if (u.locked_until > now()) return err(429, 'Too many wrong attempts. Try again in a few minutes.');
        const ok = safeEqual(await hashPassword(password, unb64(u.salt), u.iterations), unb64(u.pass_hash));
        if (!ok) {
          const fails = u.failed_logins + 1;
          await env.DB.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?')
            .bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? now() + LOCK_SECONDS : 0, u.id).run();
          return bad();
        }
        await env.DB.prepare('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?').bind(u.id).run();
        const cookie = await startSession(env, u.id);
        return json({ user: { id: u.id, email }, profile: await getProfile(env, u.id) }, 200, { 'set-cookie': cookie });
      }

      if (route === 'POST /api/logout') {
        const token = readCookie(req, COOKIE);
        if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(token)).run();
        return json({ ok: true }, 200, { 'set-cookie': cookieHeader('', 0) });
      }

      if (route === 'GET /api/username-available') {
        const u = str(url.searchParams.get('u'), 20);
        if (!USERNAME_RE.test(u)) return json({ available: false, reason: 'Use 3 to 20 letters, numbers or underscores.' });
        const me = await currentUser(req, env);
        const row = await env.DB.prepare('SELECT user_id FROM profiles WHERE username = ?').bind(u).first<{ user_id: string }>();
        return json({ available: !row || row.user_id === me?.id, reason: row && row.user_id !== me?.id ? 'That username is taken.' : '' });
      }

      // Everything below needs a signed-in user
      const user = await currentUser(req, env);
      if (route === 'GET /api/me') return json(user ? { user, profile: await getProfile(env, user.id) } : { user: null });
      if (!user) return err(401, 'Please log in.');

      if (route === 'PUT /api/profile') {
        const b = await body<Record<string, unknown>>(req);
        if (!b) return err(400, 'Bad request.');
        const name = str(b.name, 60), bio = str(b.bio, 200), city = str(b.city, 60);
        const username = str(b.username, 20);
        if (!name) return err(400, 'Please enter your name.');
        if (!USERNAME_RE.test(username)) return err(400, 'Usernames are 3 to 20 letters, numbers or underscores.');
        const clash = await env.DB.prepare('SELECT user_id FROM profiles WHERE username = ? AND user_id != ?').bind(username, user.id).first();
        if (clash) return err(409, 'That username is taken.');
        await env.DB.prepare('UPDATE profiles SET name = ?, username = ?, bio = ?, city = ?, setup_done = ? WHERE user_id = ?')
          .bind(name, username, bio, city, b.setupDone ? 1 : 0, user.id).run();
        return json({ profile: await getProfile(env, user.id) });
      }

      if (route === 'GET /api/state') {
        const row = await env.DB.prepare('SELECT data, updated_at FROM user_state WHERE user_id = ?').bind(user.id).first<{ data: string; updated_at: number }>();
        return json(row ? { data: JSON.parse(row.data), updatedAt: row.updated_at } : { data: null, updatedAt: 0 });
      }

      if (route === 'PUT /api/state') {
        const raw = await req.text();
        if (raw.length > MAX_STATE_BYTES) return err(413, 'Your data is too large to sync. Delete some documents or notes.');
        let parsed: { data?: unknown };
        try { parsed = JSON.parse(raw); } catch { return err(400, 'Bad request.'); }
        if (!parsed.data || typeof parsed.data !== 'object') return err(400, 'Bad request.');
        const t = now();
        await env.DB.prepare(
          'INSERT INTO user_state (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
        ).bind(user.id, JSON.stringify(parsed.data), t).run();
        return json({ updatedAt: t });
      }


      // ---------- friends ----------
      if (route === 'GET /api/friends') {
        const rows = await env.DB.prepare(
          `SELECT f.id, f.requester, f.status, f.created_at, p.user_id AS other, p.name, p.username
             FROM friendships f JOIN profiles p ON p.user_id = CASE WHEN f.requester = ?1 THEN f.addressee ELSE f.requester END
            WHERE f.requester = ?1 OR f.addressee = ?1 ORDER BY f.created_at DESC`,
        ).bind(user.id).all<{ id: string; requester: string; status: string; created_at: number; other: string; name: string; username: string | null }>();
        const unread = await env.DB.prepare(
          `SELECT m.from_id AS fid, COUNT(*) AS n FROM dm_messages m
            LEFT JOIN dm_reads r ON r.user_id = ?1 AND r.friend_id = m.from_id
            WHERE m.to_id = ?1 AND m.id > COALESCE(r.last_id, 0) GROUP BY m.from_id`,
        ).bind(user.id).all<{ fid: string; n: number }>();
        const un = new Map(unread.results.map(r => [r.fid, r.n]));
        const person = (r: (typeof rows.results)[number]) => ({ requestId: r.id, userId: r.other, name: r.name, username: r.username, since: r.created_at });
        return json({
          friends: rows.results.filter(r => r.status === 'accepted').map(r => ({ ...person(r), unread: un.get(r.other) ?? 0 })),
          incoming: rows.results.filter(r => r.status === 'pending' && r.requester !== user.id).map(person),
          outgoing: rows.results.filter(r => r.status === 'pending' && r.requester === user.id).map(person),
        });
      }

      if (route === 'POST /api/friends/request') {
        const b = await body<{ username?: string }>(req);
        const uname = str(b?.username, 21).replace(/^@/, '');
        if (!USERNAME_RE.test(uname)) return err(400, 'Enter their username: 3 to 20 letters, numbers or underscores.');
        const target = await env.DB.prepare('SELECT user_id, name FROM profiles WHERE username = ?').bind(uname).first<{ user_id: string; name: string }>();
        if (!target) return err(404, 'No one has that username. Check the spelling with your friend.');
        if (target.user_id === user.id) return err(400, 'That is your own username.');
        const existing = await env.DB.prepare(
          'SELECT id, requester, status FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)',
        ).bind(user.id, target.user_id).first<{ id: string; requester: string; status: string }>();
        if (existing) {
          if (existing.status === 'accepted') return err(409, `You are already friends with ${target.name || uname}.`);
          if (existing.requester === user.id) return err(409, 'You already sent them a request. They need to accept it.');
          await env.DB.prepare(`UPDATE friendships SET status = 'accepted' WHERE id = ?`).bind(existing.id).run();
          return json({ result: 'accepted', name: target.name || uname });
        }
        const pending = await env.DB.prepare(`SELECT COUNT(*) AS n FROM friendships WHERE requester = ? AND status = 'pending'`).bind(user.id).first<{ n: number }>();
        if ((pending?.n ?? 0) >= 30) return err(429, 'You have too many requests waiting. Cancel some first.');
        await env.DB.prepare(`INSERT INTO friendships (id, requester, addressee, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
          .bind(crypto.randomUUID(), user.id, target.user_id, now()).run();
        return json({ result: 'sent', name: target.name || uname });
      }

      if (route === 'POST /api/friends/respond') {
        const b = await body<{ requestId?: string; accept?: boolean }>(req);
        if (!b || typeof b.requestId !== 'string') return err(400, 'Bad request.');
        const row = await env.DB.prepare(`SELECT id FROM friendships WHERE id = ? AND addressee = ? AND status = 'pending'`).bind(b.requestId, user.id).first();
        if (!row) return err(404, 'That request is no longer there.');
        if (b.accept) await env.DB.prepare(`UPDATE friendships SET status = 'accepted' WHERE id = ?`).bind(b.requestId).run();
        else await env.DB.prepare('DELETE FROM friendships WHERE id = ?').bind(b.requestId).run();
        return json({ ok: true });
      }

      if (route === 'POST /api/friends/remove') {
        const b = await body<{ userId?: string }>(req);
        if (!b || typeof b.userId !== 'string') return err(400, 'Bad request.');
        const wasFriends = await areFriends(env, user.id, b.userId);
        await env.DB.prepare('DELETE FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)').bind(user.id, b.userId).run();
        if (wasFriends) {
          await env.DB.prepare('DELETE FROM dm_messages WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)').bind(user.id, b.userId).run();
          await env.DB.prepare('DELETE FROM dm_reads WHERE (user_id = ?1 AND friend_id = ?2) OR (user_id = ?2 AND friend_id = ?1)').bind(user.id, b.userId).run();
        }
        return json({ ok: true });
      }

      // ---------- direct messages between friends ----------
      if (route === 'GET /api/dm') {
        const other = str(url.searchParams.get('with'), 64);
        if (!other || !(await areFriends(env, user.id, other))) return err(403, 'You can only message friends.');
        const after = Math.max(0, parseInt(url.searchParams.get('after') || '0', 10) || 0);
        const rows = await env.DB.prepare(
          `SELECT id, from_id, body, created_at FROM dm_messages
            WHERE id > ?3 AND ((from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)) ORDER BY id ASC LIMIT 200`,
        ).bind(user.id, other, after).all<{ id: number; from_id: string; body: string; created_at: number }>();
        const last = rows.results.at(-1)?.id;
        if (last) await env.DB.prepare(
          'INSERT INTO dm_reads (user_id, friend_id, last_id) VALUES (?1, ?2, ?3) ON CONFLICT(user_id, friend_id) DO UPDATE SET last_id = MAX(last_id, excluded.last_id)',
        ).bind(user.id, other, last).run();
        return json({ messages: rows.results.map(m => ({ id: m.id, mine: m.from_id === user.id, text: m.body, at: m.created_at })) });
      }

      if (route === 'POST /api/dm') {
        const b = await body<{ to?: string; text?: string }>(req);
        const text = typeof b?.text === 'string' ? b.text.trim() : '';
        if (!b || typeof b.to !== 'string' || !(await areFriends(env, user.id, b.to))) return err(403, 'You can only message friends.');
        if (!text) return err(400, 'Write a message first.');
        if (text.length > MAX_DM) return err(400, `Messages can be up to ${MAX_DM} characters.`);
        const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM dm_messages WHERE from_id = ? AND created_at > ?').bind(user.id, now() - 60).first<{ n: number }>();
        if ((recent?.n ?? 0) >= 30) return err(429, 'You are sending messages too fast. Wait a moment.');
        const r = await env.DB.prepare('INSERT INTO dm_messages (from_id, to_id, body, created_at) VALUES (?, ?, ?, ?)').bind(user.id, b.to, text, now()).run();
        return json({ id: r.meta.last_row_id });
      }


      // ---------- shared projects ----------
      const isMember = async (pid: string, uid: string) =>
        !!(await env.DB.prepare('SELECT 1 AS x FROM project_members WHERE project_id = ? AND user_id = ?').bind(pid, uid).first());
      const ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

      if (url.pathname.startsWith('/api/rooms/')) {
        const pid = decodeURIComponent(url.pathname.slice('/api/rooms/'.length));
        if (req.headers.get('upgrade') !== 'websocket') return err(426, 'Expected a WebSocket.');
        const origin = req.headers.get('origin');
        if (!origin || new URL(origin).host !== url.host) return err(403, 'Bad origin');
        if (!ID_RE.test(pid) || !(await isMember(pid, user.id))) return err(403, 'You are not part of this project.');
        return env.ROOMS.get(env.ROOMS.idFromName(pid)).fetch(req);
      }

      if (route === 'GET /api/shared') {
        const projects = await env.DB.prepare(
          `SELECT s.id, s.name, s.owner_id FROM shared_projects s JOIN project_members m ON m.project_id = s.id WHERE m.user_id = ? ORDER BY s.created_at`,
        ).bind(user.id).all<{ id: string; name: string; owner_id: string }>();
        const out = [];
        for (const sp of projects.results) {
          const mem = await env.DB.prepare(
            `SELECT p.user_id, p.name, p.username FROM project_members m JOIN profiles p ON p.user_id = m.user_id WHERE m.project_id = ? ORDER BY m.added_at`,
          ).bind(sp.id).all<{ user_id: string; name: string; username: string | null }>();
          out.push({ id: sp.id, name: sp.name, ownerId: sp.owner_id, mine: sp.owner_id === user.id, members: mem.results.map(m => ({ userId: m.user_id, name: m.name, username: m.username })) });
        }
        return json({ projects: out });
      }

      if (route === 'POST /api/shared') {
        const b = await body<{ projectId?: string; name?: string }>(req);
        const pid = typeof b?.projectId === 'string' ? b.projectId : '';
        if (!ID_RE.test(pid)) return err(400, 'Bad request.');
        const existing = await env.DB.prepare('SELECT owner_id FROM shared_projects WHERE id = ?').bind(pid).first<{ owner_id: string }>();
        if (existing && existing.owner_id !== user.id) return err(409, 'That project already belongs to someone else.');
        const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM shared_projects WHERE owner_id = ?').bind(user.id).first<{ n: number }>();
        if (!existing && (count?.n ?? 0) >= 50) return err(429, 'You have shared too many projects.');
        if (!existing) {
          await env.DB.prepare('INSERT INTO shared_projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(pid, user.id, str(b?.name, 80) || 'Project', now()).run();
          await env.DB.prepare('INSERT INTO project_members (project_id, user_id, added_at) VALUES (?, ?, ?)').bind(pid, user.id, now()).run();
        } else if (b?.name) {
          await env.DB.prepare('UPDATE shared_projects SET name = ? WHERE id = ?').bind(str(b.name, 80), pid).run();
        }
        return json({ ok: true });
      }

      if (route === 'POST /api/shared/invite') {
        const b = await body<{ projectId?: string; userId?: string }>(req);
        if (!b || typeof b.projectId !== 'string' || typeof b.userId !== 'string') return err(400, 'Bad request.');
        const sp = await env.DB.prepare('SELECT owner_id FROM shared_projects WHERE id = ?').bind(b.projectId).first<{ owner_id: string }>();
        if (!sp || sp.owner_id !== user.id) return err(403, 'Only the owner can add people.');
        if (!(await areFriends(env, user.id, b.userId))) return err(403, 'You can only add friends.');
        const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM project_members WHERE project_id = ?').bind(b.projectId).first<{ n: number }>();
        if ((n?.n ?? 0) >= 20) return err(429, 'A project can have up to 20 people.');
        await env.DB.prepare('INSERT OR IGNORE INTO project_members (project_id, user_id, added_at) VALUES (?, ?, ?)').bind(b.projectId, b.userId, now()).run();
        return json({ ok: true });
      }

      if (route === 'POST /api/shared/remove') {
        const b = await body<{ projectId?: string; userId?: string }>(req);
        if (!b || typeof b.projectId !== 'string' || typeof b.userId !== 'string') return err(400, 'Bad request.');
        const sp = await env.DB.prepare('SELECT owner_id FROM shared_projects WHERE id = ?').bind(b.projectId).first<{ owner_id: string }>();
        if (!sp) return err(404, 'Project not found.');
        if (b.userId === sp.owner_id) return err(400, 'The owner cannot leave. Stop sharing instead.');
        if (sp.owner_id !== user.id && b.userId !== user.id) return err(403, 'You cannot remove other people.');
        await env.DB.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?').bind(b.projectId, b.userId).run();
        return json({ ok: true });
      }

      if (route === 'POST /api/shared/stop') {
        const b = await body<{ projectId?: string }>(req);
        if (!b || typeof b.projectId !== 'string') return err(400, 'Bad request.');
        const sp = await env.DB.prepare('SELECT owner_id FROM shared_projects WHERE id = ?').bind(b.projectId).first<{ owner_id: string }>();
        if (!sp || sp.owner_id !== user.id) return err(403, 'Only the owner can stop sharing.');
        await env.DB.prepare('DELETE FROM shared_projects WHERE id = ?').bind(b.projectId).run(); // members cascade
        await env.ROOMS.get(env.ROOMS.idFromName(b.projectId)).fetch('https://room/purge');
        return json({ ok: true });
      }

      if (route === 'POST /api/account/delete') {
        const b = await body<{ password?: string }>(req);
        const u = await env.DB.prepare('SELECT pass_hash, salt, iterations FROM users WHERE id = ?').bind(user.id).first<{ pass_hash: string; salt: string; iterations: number }>();
        if (!u || typeof b?.password !== 'string' ||
          !safeEqual(await hashPassword(b.password.slice(0, 200), unb64(u.salt), u.iterations), unb64(u.pass_hash))) return err(401, 'Wrong password.');
        await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run(); // cascades to the rest
        return json({ ok: true }, 200, { 'set-cookie': cookieHeader('', 0) });
      }

      return err(404, 'Not found.');
    } catch (e) {
      console.error('api error', e);
      return err(500, 'Something went wrong on our side. Please try again.');
    }
  },
} satisfies ExportedHandler<Env>;
