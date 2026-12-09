import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { uid, useProject, type PinLink } from '../store';

const KIND: Record<PinLink['kind'], string> = { web: 'Web page', app: 'App', repo: 'Code repo', doc: 'Doc or wiki' };
/** Only http and https links are allowed. A bare domain gets https:// added. */
export function cleanUrl(raw: string): string | null {
  const v = raw.trim(); if (!v) return null;
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; }
}
export const hostOf = (url: string) => { try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; } };

export default function Links() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const [title, setTitle] = useState(''); const [url, setUrl] = useState(''); const [kind, setKind] = useState<PinLink['kind']>('web');
  const [err, setErr] = useState('');
  if (!p) return null;
  const links = p.links ?? [];
  const add = () => {
    const u = cleanUrl(url);
    if (!u) { setErr('Enter a web address, like github.com/you/repo'); return; }
    updateProject(x => { x.links = [...(x.links ?? []), { id: uid(), title: title.trim() || hostOf(u), url: u, kind }]; });
    setTitle(''); setUrl(''); setErr('');
  };
  return (
    <div className="col" style={{ gap: 18 }}>
      <span className="mono">Pinned apps and pages</span>
      {links.length === 0 && <div className="empty">Pin the design files, repo, wiki or any page this project lives in.</div>}
      <div className="pins">
        {links.map(l => (
          <div key={l.id} className="pin">
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="row" style={{ flexWrap: 'nowrap', gap: 14, flex: 1, minWidth: 0 }}>
              <span className="pin-ico an">{l.title[0]}</span>
              <span style={{ minWidth: 0 }}><strong className="clamp1" style={{ display: 'block' }}>{l.title}</strong><span className="mono muted clamp1" style={{ display: 'block', fontSize: 11, textTransform: 'none' }}>{KIND[l.kind]} · {hostOf(l.url)}</span></span>
            </a>
            <button className="x" aria-label={`Remove ${l.title}`} onClick={() => updateProject(x => { x.links = (x.links ?? []).filter(y => y.id !== l.id); })}>×</button>
          </div>
        ))}
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label className="lbl grow" style={{ minWidth: 160 }}><span>Name</span><input className="field" value={title} maxLength={40} placeholder="Design files" onChange={e => setTitle(e.target.value)} /></label>
        <label className="lbl grow" style={{ minWidth: 220 }}><span>Address</span><input className="field" value={url} placeholder="figma.com/file/…" onChange={e => { setUrl(e.target.value); setErr(''); }} onKeyDown={e => e.key === 'Enter' && add()} /></label>
        <label className="lbl"><span>Type</span>
          <select className="field" value={kind} onChange={e => setKind(e.target.value as PinLink['kind'])}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <button className="btn" onClick={add} disabled={!url.trim()}>+ Pin</button>
      </div>
      {err && <span role="alert" style={{ color: '#A9533C', fontWeight: 600 }}>{err}</span>}
    </div>
  );
}
