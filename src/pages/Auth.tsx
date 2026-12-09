import { useState } from 'react';
import { useAuth } from '../auth';
import { LogoMark, Lighthouse } from '../ui';

export default function AuthPage() {
  const { signup, login } = useAuth();
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    const msg = await (mode === 'signup' ? signup : login)(email, password);
    setBusy(false);
    if (msg) setError(msg);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="col" style={{ width: 460, maxWidth: '100%', gap: 22 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div className="an logo" style={{ fontSize: 40 }}><LogoMark size={30} />Pharos</div>
          <Lighthouse />
        </div>
        <nav className="ptabs" aria-label="Sign in or sign up">
          <button className={`ptab ${mode === 'signup' ? 'on' : ''}`} style={{ background: '#EFE2C6' }} onClick={() => { setMode('signup'); setError(''); }}>Sign up</button>
          <button className={`ptab ${mode === 'login' ? 'on' : ''}`} style={{ background: '#DFE2D0' }} onClick={() => { setMode('login'); setError(''); }}>Log in</button>
        </nav>
        <form className="panel col" style={{ gap: 16, minHeight: 0, marginTop: -22 }} onSubmit={submit}>
          <h1 className="an" style={{ fontSize: 34, lineHeight: 1 }}>{mode === 'signup' ? 'Start your shelf' : 'Welcome back'}</h1>
          <label className="lbl"><span>Email</span>
            <input className="field" type="email" autoComplete="email" required autoFocus value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label className="lbl"><span>Password</span>
            <input className="field" type="password" required minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password} onChange={e => setPassword(e.target.value)} />
            {mode === 'signup' && <span className="muted" style={{ fontSize: 13, textTransform: 'none', letterSpacing: 0, fontFamily: 'Inter' }}>At least 8 characters.</span>}
          </label>
          {error && <div role="alert" style={{ color: '#A9533C', fontWeight: 600 }}>{error}</div>}
          <button className="btn" disabled={busy}>{busy ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Log in'}</button>
          <span className="muted" style={{ fontSize: 14 }}>
            {mode === 'signup' ? 'Already have an account? ' : 'New here? '}
            <button type="button" style={{ border: 0, background: 'none', textDecoration: 'underline', cursor: 'pointer', padding: 0 }} onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError(''); }}>
              {mode === 'signup' ? 'Log in' : 'Sign up'}
            </button>
          </span>
        </form>
      </div>
    </div>
  );
}
