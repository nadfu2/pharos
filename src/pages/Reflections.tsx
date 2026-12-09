import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { parseYmd, uid, unitWord, useProject, ymd } from '../store';

const MOODS = ['Great', 'Good', 'Okay', 'Stuck'];
const PROMPTS = ['What clicked?', 'What was hard?', 'What will I do differently next time?'];

export default function Reflections() {
  const { pid } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [mood, setMood] = useState('Good');
  const [unitId, setUnitId] = useState('');
  if (!p) return null;
  const save = () => {
    if (!text.trim()) return;
    updateProject((x, s) => {
      x.reflections.unshift({ id: uid(), date: ymd(), title: title.trim() || 'Reflection', text: text.trim(), mood, unitId: unitId || undefined });
      log(s, `Wrote a reflection in ${x.name}`, x.id);
    });
    setTitle(''); setText('');
  };
  return (
    <div className="side" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
      <div className="card col" style={{ background: '#fff' }}>
        <span className="an" style={{ fontSize: 26 }}>New reflection</span>
        <input className="field" value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" />
        <div className="chips">{PROMPTS.map(q => <button key={q} className="ghost" style={{ textTransform: 'none' }} onClick={() => setText(t => `${t}${t ? '\n\n' : ''}${q}\n`)}>{q}</button>)}</div>
        <textarea className="field" rows={8} value={text} onChange={e => setText(e.target.value)} placeholder="How did it go?" />
        <div className="chips">
          <span className="mono">Mood</span>
          {MOODS.map(m => <button key={m} className={`ob ${mood === m ? 'on' : ''}`} onClick={() => setMood(m)}>{m}</button>)}
        </div>
        <select className="field" value={unitId} onChange={e => setUnitId(e.target.value)}>
          <option value="">Not linked to a {unitWord(p).toLowerCase()}</option>
          {p.units.map((u, i) => <option key={u.id} value={u.id}>{unitWord(p)} {i + 1}: {u.title}</option>)}
        </select>
        <button className="btn" onClick={save} disabled={!text.trim()}>Save reflection</button>
      </div>
      <div className="col" style={{ gap: 14 }}>
        {p.reflections.length === 0 && <div className="empty">No reflections yet.</div>}
        {p.reflections.map(r => {
          const u = p.units.find(x => x.id === r.unitId);
          return (
            <article key={r.id} className="card" style={{ background: '#FBF7EF' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="mono muted" style={{ fontSize: 12 }}>{parseYmd(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}{u ? ` · ${u.title}` : ''}</span>
                <span className="row" style={{ gap: 4 }}><span className="pill">{r.mood}</span>
                  <button className="x" aria-label="Delete reflection" onClick={() => { if (confirm('Delete this reflection?')) updateProject(x => { x.reflections = x.reflections.filter(y => y.id !== r.id); }); }}>×</button></span>
              </div>
              <h3 className="pf" style={{ fontSize: 22, margin: '6px 0' }}>{r.title}</h3>
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{r.text}</p>
            </article>
          );
        })}
      </div>
    </div>
  );
}
