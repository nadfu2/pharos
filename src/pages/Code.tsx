import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { uid, useProject, type Snippet } from '../store';
import { CodeEditor, PyConsole } from '../code';
import { download } from '../ui';

const EXT: Record<Snippet['lang'], string> = { python: 'py', javascript: 'js', text: 'txt' };

export default function Code() {
  const { pid } = useParams();
  const { project: p, updateProject } = useProject(pid);
  const [selId, setSelId] = useState<string>('');
  if (!p) return null;
  const s = p.snippets.find(x => x.id === selId) || p.snippets[0];
  const edit = (fn: (x: Snippet) => void) => updateProject(x => { const y = x.snippets.find(z => z.id === s.id); if (y) fn(y); });
  const add = () => {
    const id = uid();
    updateProject(x => { x.snippets.push({ id, name: `script${x.snippets.length + 1}.py`, lang: 'python', code: 'print("Hello from Pharos")\n' }); });
    setSelId(id);
  };
  return (
    <div className="side" style={{ gridTemplateColumns: '230px minmax(0, 1fr)' }}>
      <div className="col" style={{ gap: 4 }}>
        {p.snippets.map(x => (
          <button key={x.id} className={`list-item ${s?.id === x.id ? 'on' : ''}`} onClick={() => setSelId(x.id)}>
            <span className="code grow">{x.name}</span>
          </button>
        ))}
        <button className="ghost" style={{ marginTop: 8 }} onClick={add}>+ New file</button>
      </div>
      {!s ? <div className="empty">No code yet. Make a file to start.</div> : (
        <div className="col" style={{ gap: 14 }}>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="field code grow" value={s.name} onChange={e => edit(x => { x.name = e.target.value; })} aria-label="File name" />
            <select className="field" style={{ width: 150 }} value={s.lang} onChange={e => edit(x => { x.lang = e.target.value as Snippet['lang']; })} aria-label="Language">
              <option value="python">Python</option><option value="javascript">JavaScript</option><option value="text">Plain text</option>
            </select>
            <button className="ob" onClick={() => download(new Blob([s.code], { type: 'text/plain' }), s.name.includes('.') ? s.name : `${s.name}.${EXT[s.lang]}`)}>Download</button>
            <button className="ob" onClick={() => navigator.clipboard?.writeText(s.code)}>Copy</button>
            <button className="x" aria-label="Delete file" onClick={() => { if (confirm(`Delete ${s.name}?`)) { updateProject(x => { x.snippets = x.snippets.filter(y => y.id !== s.id); }); setSelId(''); } }}>×</button>
          </div>
          <CodeEditor value={s.code} onChange={v => edit(x => { x.code = v; })} />
          {s.lang === 'python'
            ? <PyConsole code={s.code} />
            : <span className="muted" style={{ fontSize: 14 }}>Only Python runs inside Pharos for now. Use Mini projects to open other code on GitHub or a live site.</span>}
          <span className="muted" style={{ fontSize: 13 }}>Tip: in Docs, use Insert → Code to drop this file into a document.</span>
        </div>
      )}
    </div>
  );
}
