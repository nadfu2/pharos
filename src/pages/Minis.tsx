import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { uid, useProject, type Mini } from '../store';
import { CodeEditor, PyConsole } from '../code';
import { StatusPill } from '../ui';

type Mode = 'here' | 'popup' | 'site';
const normal = (u: string) => (!u.trim() ? '' : /^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);

export default function Minis() {
  const { pid } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const [selId, setSelId] = useState('');
  const [mode, setMode] = useState<Mode>('here');
  const [item, setItem] = useState('');
  if (!p) return null;
  const m = p.minis.find(x => x.id === selId) || p.minis[0];
  const edit = (fn: (x: Mini) => void) => updateProject(x => { const y = x.minis.find(z => z.id === m.id); if (y) fn(y); });
  const add = (kind: Mini['kind']) => {
    const id = uid();
    updateProject((x, s) => {
      x.minis.push({ id, kind, title: kind === 'code' ? 'New code project' : 'New build', status: 'todo', notes: '', checklist: [], code: kind === 'code' ? 'print("Hello")\n' : undefined });
      log(s, `Started a mini project in ${x.name}`, x.id);
    });
    setSelId(id);
  };
  const target = m ? normal(m.site || '') || normal(m.repo || '') : '';
  const launch = () => {
    if (!target) return;
    if (mode === 'popup') window.open(target, 'pharos-popup', 'popup,width=1000,height=720');
    else window.open(target, '_blank', 'noopener');
  };

  return (
    <div className="side" style={{ gridTemplateColumns: '270px minmax(0, 1fr)' }}>
      <div className="col" style={{ gap: 8 }}>
        {p.minis.map(x => (
          <button key={x.id} className={`list-item ${m?.id === x.id ? 'on' : ''}`} onClick={() => setSelId(x.id)} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <span className="mono muted" style={{ fontSize: 11 }}>{x.kind === 'code' ? '</> Code' : '⚒ Build'}</span>
            <strong>{x.title}</strong>
            <StatusPill status={x.status} />
          </button>
        ))}
        <div className="row" style={{ marginTop: 6 }}>
          <button className="ghost" onClick={() => add('code')}>+ Code</button>
          <button className="ghost" onClick={() => add('build')}>+ Build</button>
        </div>
      </div>

      {!m ? <div className="empty">No mini projects yet. Add a coding project or a physical build.</div> : (
        <div className="col" style={{ gap: 16 }}>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="inline an grow" style={{ fontSize: 30 }} value={m.title} onChange={e => edit(x => { x.title = e.target.value; })} aria-label="Title" />
            <StatusPill status={m.status} onChange={s => edit(x => { x.status = s; })} />
            <button className="x" aria-label="Delete mini project" onClick={() => { if (confirm(`Delete ${m.title}?`)) { updateProject(x => { x.minis = x.minis.filter(y => y.id !== m.id); }); setSelId(''); } }}>×</button>
          </div>
          <textarea className="field" rows={2} value={m.notes} placeholder="What is it?" onChange={e => edit(x => { x.notes = e.target.value; })} />

          <div className="grid2" style={{ gap: 12 }}>
            <label className="lbl"><span>GitHub repo</span><input className="field" value={m.repo || ''} placeholder="github.com/you/project" onChange={e => edit(x => { x.repo = e.target.value; })} /></label>
            <label className="lbl"><span>Live site (optional)</span><input className="field" value={m.site || ''} placeholder="your-app.pages.dev" onChange={e => edit(x => { x.site = e.target.value; })} /></label>
          </div>

          {m.kind === 'code' && (
            <div className="card col" style={{ background: '#fff' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="an" style={{ fontSize: 24 }}>Try it</span>
                <div className="row" role="radiogroup" aria-label="Where to run">
                  {([['here', 'In Pharos'], ['popup', 'Pop-up'], ['site', 'Site ↗']] as [Mode, string][]).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={mode === k} className={`ob ${mode === k ? 'on' : ''}`} onClick={() => setMode(k)}>{l}</button>
                  ))}
                </div>
              </div>
              {mode === 'here' ? (
                <>
                  <CodeEditor value={m.code || ''} onChange={v => edit(x => { x.code = v; })} minHeight={220} />
                  <PyConsole code={m.code || ''} />
                </>
              ) : (
                <div className="col">
                  <span className="muted">{target ? `Opens ${target} ${mode === 'popup' ? 'in a pop-up window' : 'in a new tab'}.` : 'Add a GitHub repo or live site link above first.'}</span>
                  <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={!target} onClick={launch}>{mode === 'popup' ? 'Open pop-up' : 'Open site ↗'}</button>
                </div>
              )}
            </div>
          )}

          <div className="col" style={{ gap: 6 }}>
            <span className="mono">Checklist</span>
            {m.checklist.map(c => (
              <label key={c.id} className="row" style={{ flexWrap: 'nowrap' }}>
                <input type="checkbox" checked={c.done} style={{ width: 17, height: 17, accentColor: '#2A2520' }} onChange={() => edit(x => { const y = x.checklist.find(z => z.id === c.id)!; y.done = !y.done; })} />
                <span className="grow" style={{ textDecoration: c.done ? 'line-through' : 'none' }}>{c.text}</span>
                <button className="x" aria-label="Remove step" onClick={e => { e.preventDefault(); edit(x => { x.checklist = x.checklist.filter(z => z.id !== c.id); }); }}>×</button>
              </label>
            ))}
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="field" value={item} onChange={e => setItem(e.target.value)} placeholder="Add a step"
                onKeyDown={e => { if (e.key === 'Enter' && item.trim()) { edit(x => { x.checklist.push({ id: uid(), text: item.trim(), done: false }); }); setItem(''); } }} />
              <button className="ghost" onClick={() => { if (item.trim()) { edit(x => { x.checklist.push({ id: uid(), text: item.trim(), done: false }); }); setItem(''); } }}>+ Step</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
