import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { parseYmd, uid, unitWord, useProject, type Block, type Project } from '../store';
import { StatusPill } from '../ui';
import SyllabusImport from './SyllabusImport';

const BAND_COLORS = ['#6B84B0', '#C9694E', '#DDAA4F', '#93A174', '#E2A99B'];

export default function Modules() {
  const { pid } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const [sel, setSel] = useState(0);
  const [imp, setImp] = useState(false);
  if (!p) return null;
  const word = unitWord(p);
  const i = Math.min(sel, Math.max(0, p.units.length - 1));
  const u = p.units[i];

  const addUnit = () => {
    updateProject(x => { x.units.push({ id: uid(), title: `${unitWord(x)} ${x.units.length + 1}`, status: 'todo', blocks: [] }); });
    setSel(p.units.length);
  };
  const move = (dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= p.units.length) return;
    updateProject(x => { [x.units[i], x.units[j]] = [x.units[j], x.units[i]]; });
    setSel(j);
  };
  const edit = (fn: (b: Project['units'][number]) => void) => updateProject(x => fn(x.units[i]));
  const editBlock = (bid: string, fn: (b: Block) => void) => edit(un => { const b = un.blocks.find(y => y.id === bid); if (b) fn(b); });

  return (
    <div className="col" style={{ gap: 20 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <details className="pop">
          <summary className="ghost" style={{ display: 'inline-flex', alignItems: 'center', listStyle: 'none' }}>Called: {word}s ▾</summary>
          <span className="row pop-body" style={{ left: 0, right: 'auto', background: '#FBF7EF', padding: 10, borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.25)' }}>
            <button className={`ob ${p.kind === 'learning' ? 'on' : ''}`} onClick={() => updateProject(x => { x.kind = 'learning'; })}>Modules</button>
            <button className={`ob ${p.kind === 'creative' ? 'on' : ''}`} onClick={() => updateProject(x => { x.kind = 'creative'; })}>Stages</button>
          </span>
        </details>
        <div className="row">
          <button className="ob" onClick={() => setImp(true)}>Import syllabus</button>
          <button className="btn" onClick={addUnit}>+ {word}</button>
        </div>
      </div>
      {imp && <SyllabusImport project={p} onClose={() => setImp(false)} />}

      {!u ? <div className="empty">No {word.toLowerCase()}s yet. Add one, or <button className="ghost" onClick={() => setImp(true)}>import a syllabus</button> and I’ll split it up for you.</div> : (
        <div className="side">
          <nav className="srail" aria-label={`${word}s`}>
            {p.units.map((x, k) => (
              <button key={x.id} className={`sitem ${k === i ? 'on' : ''}`} onClick={() => setSel(k)} aria-current={k === i ? 'true' : undefined}>
                <i className={`sq ${x.status}`} aria-label={x.status} />
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="clamp" style={{ display: '-webkit-box', textDecoration: x.status === 'done' ? 'line-through' : 'none', opacity: x.status === 'done' ? .6 : 1 }}>{x.title}</span>
                  {x.due && <span className="mono muted" style={{ display: 'block', fontSize: 11 }}>{parseYmd(x.due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
                </span>
                <span className="mono muted" style={{ fontSize: 11 }}>{String(k + 1).padStart(2, '0')}</span>
              </button>
            ))}
          </nav>

          <div className="col" style={{ gap: 16 }}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="inline an grow" style={{ fontSize: 32 }} value={u.title} onChange={e => edit(x => { x.title = e.target.value; })} aria-label={`${word} title`} />
            </div>
            <div className="row">
              <StatusPill status={u.status} onChange={s => updateProject((x, st) => { x.units[i].status = s; if (s === 'done') log(st, `${u.title} marked done`, x.id); })} />
              <label className="row mono" style={{ gap: 6 }}>Start
                <input type="date" className="field" style={{ width: 'auto', minHeight: 34 }} value={u.start || ''} onChange={e => edit(x => { x.start = e.target.value || undefined; })} />
              </label>
              <label className="row mono" style={{ gap: 6 }}>Due
                <input type="date" className="field" style={{ width: 'auto', minHeight: 34 }} value={u.due || ''} onChange={e => edit(x => { x.due = e.target.value || undefined; })} />
              </label>
              <span className="grow" />
              <button className="ob" onClick={() => move(-1)} disabled={i === 0} aria-label="Move up">↑</button>
              <button className="ob" onClick={() => move(1)} disabled={i === p.units.length - 1} aria-label="Move down">↓</button>
              <button className="ob" onClick={() => { if (confirm(`Delete ${u.title}?`)) { updateProject(x => { x.units.splice(i, 1); }); setSel(Math.max(0, i - 1)); } }}>Delete</button>
            </div>

            {u.blocks.map((b, bi) => (
              <BlockView key={b.id} b={b} n={i + 1} color={BAND_COLORS[i % 5]} edit={fn => editBlock(b.id, fn)}
                remove={() => edit(x => { x.blocks.splice(bi, 1); })}
                move={d => edit(x => { const j = bi + d; if (j >= 0 && j < x.blocks.length) [x.blocks[bi], x.blocks[j]] = [x.blocks[j], x.blocks[bi]]; })} />
            ))}

            <div className="chips" style={{ borderTop: '1.5px dashed #CFC6B5', paddingTop: 14 }}>
              <span className="mono">+ Add a block</span>
              <button className="ob" onClick={() => edit(x => { x.blocks.push({ id: uid(), type: 'plan', plan: { concepts: [], examples: [], outcome: '' } }); })}>Plan</button>
              <button className="ob" onClick={() => edit(x => { x.blocks.push({ id: uid(), type: 'table', title: 'Lessons', table: { columns: ['Lesson', 'Topic', 'Status', 'Link'], rows: [['', '', '', '']] } }); })}>Table</button>
              <button className="ob" onClick={() => edit(x => { x.blocks.push({ id: uid(), type: 'links', links: [] }); })}>Shortlinks</button>
              <button className="ob" onClick={() => edit(x => { x.blocks.push({ id: uid(), type: 'note', title: 'Notes', text: '' }); })}>Note</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BlockTools({ label, remove, move }: { label: string; remove: () => void; move: (d: -1 | 1) => void }) {
  return (
    <div className="block-head">
      <span className="mono muted" style={{ fontSize: 12 }}>{label}</span>
      <span className="row" style={{ gap: 2 }}>
        <button className="x" aria-label="Move block up" onClick={() => move(-1)}>↑</button>
        <button className="x" aria-label="Move block down" onClick={() => move(1)}>↓</button>
        <button className="x" aria-label="Delete block" onClick={remove}>×</button>
      </span>
    </div>
  );
}

const lines = (s: string) => s.split('\n');

function BlockView({ b, n, color, edit, remove, move }: { b: Block; n: number; color: string; edit: (fn: (b: Block) => void) => void; remove: () => void; move: (d: -1 | 1) => void }) {
  if (b.type === 'plan' && b.plan) {
    const plan = b.plan;
    return (
      <div className="col" style={{ gap: 6 }}>
        <BlockTools label="Plan" remove={remove} move={move} />
        <div className="band">
          <div className="n" style={{ background: color }}>{String(n).padStart(2, '0')}</div>
          <div>
            <span className="mono" style={{ fontSize: 12 }}>Core concepts</span>
            <textarea className="inline" rows={4} value={plan.concepts.join('\n')} placeholder="One per line" onChange={e => edit(x => { x.plan!.concepts = lines(e.target.value); })} />
          </div>
          <div>
            <span className="mono" style={{ fontSize: 12 }}>Project examples</span>
            <textarea className="inline" rows={4} value={plan.examples.join('\n')} placeholder="One per line" onChange={e => edit(x => { x.plan!.examples = lines(e.target.value); })} />
          </div>
          <div>
            <span className="mono" style={{ fontSize: 12 }}>Primary outcome</span>
            <textarea className="inline pf" style={{ fontSize: 17 }} rows={4} value={plan.outcome} placeholder="What you'll be able to do" onChange={e => edit(x => { x.plan!.outcome = e.target.value; })} />
          </div>
        </div>
      </div>
    );
  }
  if (b.type === 'table' && b.table) {
    const t = b.table;
    return (
      <div className="block">
        <BlockTools label="Table" remove={remove} move={move} />
        <input className="inline an" style={{ fontSize: 20 }} value={b.title || ''} placeholder="Table name" onChange={e => edit(x => { x.title = e.target.value; })} />
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                {t.columns.map((c, ci) => (
                  <th key={ci}>
                    <div className="row" style={{ flexWrap: 'nowrap', gap: 0 }}>
                      <input value={c} aria-label={`Column ${ci + 1}`} onChange={e => edit(x => { x.table!.columns[ci] = e.target.value; })} />
                      {t.columns.length > 1 && <button className="x" style={{ fontSize: 14 }} aria-label="Delete column" onClick={() => edit(x => { x.table!.columns.splice(ci, 1); x.table!.rows.forEach(r => r.splice(ci, 1)); })}>×</button>}
                    </div>
                  </th>
                ))}
                <th style={{ width: 36 }} />
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, ri) => (
                <tr key={ri}>
                  {t.columns.map((_, ci) => (
                    <td key={ci}><CellInput value={r[ci] || ''} onChange={v => edit(x => { x.table!.rows[ri][ci] = v; })} /></td>
                  ))}
                  <td><button className="x" aria-label="Delete row" onClick={() => edit(x => { x.table!.rows.splice(ri, 1); })}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row">
          <button className="ghost" onClick={() => edit(x => { x.table!.rows.push(x.table!.columns.map(() => '')); })}>+ Row</button>
          <button className="ghost" onClick={() => edit(x => { x.table!.columns.push('New'); x.table!.rows.forEach(r => r.push('')); })}>+ Column</button>
        </div>
      </div>
    );
  }
  if (b.type === 'links') {
    return <LinksBlock b={b} edit={edit} remove={remove} move={move} />;
  }
  return (
    <div className="block">
      <BlockTools label="Note" remove={remove} move={move} />
      <input className="inline an" style={{ fontSize: 20 }} value={b.title || ''} placeholder="Title" onChange={e => edit(x => { x.title = e.target.value; })} />
      <textarea className="field" rows={4} value={b.text || ''} onChange={e => edit(x => { x.text = e.target.value; })} />
    </div>
  );
}

/** Cells that look like a URL become clickable while not focused. */
function CellInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [focus, setFocus] = useState(false);
  if (!focus && /^https?:\/\/\S+$/.test(value)) {
    return (
      <div className="row" style={{ padding: '0 10px', flexWrap: 'nowrap' }}>
        <a href={value} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', color: '#4E6A9A' }}>{new URL(value).hostname} ↗</a>
        <button className="x" style={{ fontSize: 13 }} aria-label="Edit link" onClick={() => setFocus(true)}>✎</button>
      </div>
    );
  }
  return <input value={value} autoFocus={focus} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onChange={e => onChange(e.target.value)} />;
}

function LinksBlock({ b, edit, remove, move }: { b: Block; edit: (fn: (b: Block) => void) => void; remove: () => void; move: (d: -1 | 1) => void }) {
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const add = () => {
    if (!url.trim()) return;
    const full = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    edit(x => { (x.links ||= []).push({ id: uid(), label: label.trim() || full.replace(/^https?:\/\//, ''), url: full }); });
    setLabel(''); setUrl('');
  };
  return (
    <div className="block">
      <BlockTools label="Shortlinks" remove={remove} move={move} />
      <div className="chips">
        {(b.links || []).map(l => (
          <span key={l.id} className="pill" style={{ padding: '4px 4px 4px 12px', color: '#2A2520' }}>
            <a href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a>
            <button className="x" style={{ fontSize: 14, padding: '0 4px' }} aria-label={`Remove ${l.label}`} onClick={() => edit(x => { x.links = x.links!.filter(y => y.id !== l.id); })}>×</button>
          </span>
        ))}
        {!(b.links || []).length && <span className="muted" style={{ fontSize: 14 }}>No links yet.</span>}
      </div>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="field" style={{ maxWidth: 200 }} value={label} onChange={e => setLabel(e.target.value)} placeholder="Label" />
        <input className="field" value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="https://…" />
        <button className="ghost" onClick={add}>+ Link</button>
      </div>
    </div>
  );
}
