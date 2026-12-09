// Pharos API: accounts, sessions and per-user saved data on Cloudflare D1.
// Routes under /api/* run this Worker first; everything else is the static app.

interface Env {
  DB: D1Database;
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
