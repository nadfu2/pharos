import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { useStore, type Project } from '../store';
import { refreshShared, shareProject, sharedApi } from './sync';

interface Friend { userId: string; name: string; username: string | null }

/** Who is on this project, and sharing it with friends who have accounts. */
export default function PeopleBox({ p, updateProject }: { p: Project; updateProject: (fn: (x: Project) => void) => void }) {
  const { user, profile } = useAuth();
  const { state } = useStore();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [pick, setPick] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try { const r = await fetch('/api/friends'); if (r.ok) setFriends((await r.json()).friends); } catch { /* offline */ }
  };
  useEffect(() => { load(); }, []);
  const memberIds = new Set(p.shared?.members.map(m => m.userId));
  const addable = (friends ?? []).filter(f => !memberIds.has(f.userId));
  const label = (f: Friend) => `${f.name || f.username}${f.username ? ` (@${f.username})` : ''}`;
  const done = (e: string | null) => { setErr(e ?? ''); setBusy(false); refreshShared(); };

  const shareWith = async (userId: string) => {
    setBusy(true); setErr('');
    if (!p.shared) {
      const e = await shareProject(p.id, p.name);
      if (e) { done(e); return; }
      const me = { userId: user!.id, name: profile?.name || state.profile.name || 'Me', username: profile?.username ?? null };
      updateProject(x => { x.shared = { owner: true, members: [me] }; });
    }
    const e = await sharedApi('/api/shared/invite', { projectId: p.id, userId });
    setPick(''); done(e);
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      {p.shared ? (
        <>
          <div className="row">
            <span className="mono">Shared with</span>
            {p.shared.members.map(m => (
              <span key={m.userId} className="pill">{m.name || m.username}{m.userId === user?.id ? ' (you)' : ''}{m.username ? <span className="muted"> @{m.username}</span> : null}
                {p.shared!.owner && m.userId !== user?.id && (
                  <button className="x" style={{ fontSize: 14, padding: 0 }} aria-label={`Remove ${m.name}`} onClick={async () => { if (confirm(`Remove ${m.name || m.username} from this project?`)) done(await sharedApi('/api/shared/remove', { projectId: p.id, userId: m.userId })); }}>×</button>
                )}
              </span>
            ))}
          </div>
          {p.shared.owner && (
            <div className="row">
              <select className="field" style={{ width: 'auto', minHeight: 34 }} value={pick} disabled={busy} onChange={e => { setPick(e.target.value); if (e.target.value) shareWith(e.target.value); }} aria-label="Add a friend to this project">
                <option value="">+ Add friend</option>
                {addable.map(f => <option key={f.userId} value={f.userId}>{label(f)}</option>)}
              </select>
              <button className="ob" onClick={async () => { if (confirm('Stop sharing? Everyone else loses access. You keep your copy.')) { const e = await sharedApi('/api/shared/stop', { projectId: p.id }); if (!e) updateProject(x => { delete x.shared; }); done(e); } }}>Stop sharing</button>
            </div>
          )}
          {!p.shared.owner && (
            <div className="row"><button className="ob" onClick={async () => { if (confirm('Leave this project? It will disappear from your shelf.')) { const e = await sharedApi('/api/shared/remove', { projectId: p.id, userId: user!.id }); done(e); } }}>Leave project</button></div>
          )}
          <span className="muted" style={{ fontSize: 14 }}>Everyone here sees changes live: tasks, calendar, chat, and documents you edit together. Uploaded files stay on the device they were added from.</span>
        </>
      ) : (
        <>
          <div className="row">
            <span className="mono">Share this project</span>
            <select className="field" style={{ width: 'auto', minHeight: 34 }} value={pick} disabled={busy || !friends?.length} onChange={e => { setPick(e.target.value); if (e.target.value) shareWith(e.target.value); }} aria-label="Share with a friend">
              <option value="">{friends && !friends.length ? 'No friends with accounts yet' : '+ Add friend'}</option>
              {addable.map(f => <option key={f.userId} value={f.userId}>{label(f)}</option>)}
            </select>
          </div>
          {friends && !friends.length && <span className="muted" style={{ fontSize: 14 }}>Add your friend on the <Link to="/friends">Friends page</Link> first. Once they accept, you can pick them here.</span>}
          {friends && !!friends.length && <span className="muted" style={{ fontSize: 14 }}>Picking a friend shares this project with them. You both edit the same project and see each other's changes live.</span>}
        </>
      )}
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}
