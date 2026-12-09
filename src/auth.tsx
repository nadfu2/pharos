import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export interface AccountUser { id: string; email: string }
export interface AccountProfile { name: string; username: string | null; bio: string; city: string; setupDone: boolean }

interface Ctx {
  status: 'loading' | 'out' | 'in';
  user: AccountUser | null;
  profile: AccountProfile | null;
  signup: (email: string, password: string) => Promise<string | null>;
  login: (email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  saveProfile: (p: { name: string; username: string; bio: string; city: string; setupDone: boolean }) => Promise<string | null>;
  deleteAccount: (password: string) => Promise<string | null>;
}
const AuthCtx = createContext<Ctx | null>(null);

async function call(path: string, method: string, data?: unknown) {
  const r = await fetch(path, { method, headers: data ? { 'content-type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  let body: any = null;
  try { body = await r.json(); } catch { /* empty body */ }
  return { ok: r.ok, status: r.status, body };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Ctx['status']>('loading');
  const [user, setUser] = useState<AccountUser | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);

  const apply = (b: any) => {
    setUser(b?.user ?? null); setProfile(b?.profile ?? null);
    setStatus(b?.user ? 'in' : 'out');
  };
  useEffect(() => {
    call('/api/me', 'GET').then(r => apply(r.ok ? r.body : null)).catch(() => setStatus('out'));
  }, []);

  const authCall = useCallback(async (path: string, email: string, password: string) => {
    try {
      const r = await call(path, 'POST', { email, password });
      if (!r.ok) return r.body?.error || 'Something went wrong. Please try again.';
      apply(r.body); return null;
    } catch { return 'Could not reach the server. Check your connection and try again.'; }
  }, []);

  const value: Ctx = {
    status, user, profile,
    signup: (e, p) => authCall('/api/signup', e, p),
    login: (e, p) => authCall('/api/login', e, p),
    logout: async () => {
      try { await call('/api/logout', 'POST', {}); } catch { /* ignore */ }
      // Drop the cached copy of this account's data on this device
      if (user) try { localStorage.removeItem(`pharos:v1:${user.id}`); } catch { /* ignore */ }
      apply(null);
    },
    saveProfile: async p => {
      try {
        const r = await call('/api/profile', 'PUT', p);
        if (!r.ok) return r.body?.error || 'Could not save your profile.';
        setProfile(r.body.profile); return null;
      } catch { return 'Could not reach the server. Check your connection and try again.'; }
    },
    deleteAccount: async password => {
      try {
        const r = await call('/api/account/delete', 'POST', { password });
        if (!r.ok) return r.body?.error || 'Could not delete the account.';
        if (user) try { localStorage.removeItem(`pharos:v1:${user.id}`); } catch { /* ignore */ }
        apply(null); return null;
      } catch { return 'Could not reach the server. Check your connection and try again.'; }
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
