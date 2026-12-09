import { useRef, useState } from 'react';
import { set } from 'idb-keyval';
import { uid, unitWord, useProject, type Block, type Project, type Unit } from '../store';
import { Modal } from '../ui';
import { extractLines, ExtractError } from '../lib/extract';
import { parseSyllabus, type Line, type Parsed } from '../lib/syllabus';

interface Draft { key: string; include: boolean; title: string; start: string; due: string; topics: string; examples: string; readings: string; tasks: string; outcome: string }

const toDraft = (u: Parsed['units'][number]): Draft => ({
  key: uid(), include: true, title: u.title, start: u.start || '', due: u.due || '', topics: u.topics.join('\n'), examples: u.examples.join('\n'), readings: u.readings.join('\n'), tasks: u.tasks.join('\n'), outcome: u.outcome,
});
const split = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean);

function toUnit(d: Draft): Unit {
  const blocks: Block[] = [];
  const topics = split(d.topics);
  if (topics.length || split(d.examples).length || d.outcome.trim()) blocks.push({ id: uid(), type: 'plan', plan: { concepts: topics, examples: split(d.examples), outcome: d.outcome.trim() } });
  if (split(d.readings).length) blocks.push({ id: uid(), type: 'note', title: 'Readings & resources', text: split(d.readings).map(x => `• ${x}`).join('\n') });
  if (split(d.tasks).length) blocks.push({ id: uid(), type: 'note', title: 'Assignments & deadlines', text: split(d.tasks).map(x => `• ${x}`).join('\n') });
  return { id: uid(), title: d.title.trim() || 'Untitled', status: 'todo', start: d.start || undefined, due: d.due || undefined, blocks };
}

const isBlankDefault = (p: Project) => p.units.every(u => !u.blocks.length && new RegExp(`^(Module|Stage) \\d+$`).test(u.title));

export default function SyllabusImport({ project, onClose }: { project: Project; onClose: () => void }) {
  const { updateProject, log } = useProject(project.id);
  const word = unitWord(project);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [replace, setReplace] = useState(isBlankDefault(project));
  const [addEvents, setAddEvents] = useState(true);
  const [keepFile, setKeepFile] = useState(true);
  const [chunks, setChunks] = useState(6);
  const [tabs, setTabs] = useState<Record<number, boolean>>({});

  const load = async (f: File | undefined | null) => {
    if (!f) return;
    setBusy(true); setError('');
    try {
      const ls = await extractLines(f);
      const res = parseSyllabus(ls);
      if (!res.units.length) throw new ExtractError('I could read the file but found no topics to turn into modules. Is it the full syllabus?');
      setFile(f); setLines(ls); setParsed(res); setDrafts(res.units.map(toDraft)); setTabs({}); setChunks(Math.max(2, Math.min(12, res.units.length)));
      setOpen(null);
    } catch (e) {
      setError(e instanceof ExtractError ? e.message : 'Something went wrong reading that file. Try a different copy of it.');
    }
    setBusy(false);
  };

  const resplit = () => {
    if (!lines) return;
    const res = parseSyllabus(lines, { forceChunks: chunks });
    setParsed({ ...res, events: parsed?.events ?? res.events }); setDrafts(res.units.map(toDraft));
  };
  const patch = (key: string, p: Partial<Draft>) => setDrafts(ds => ds.map(d => (d.key === key ? { ...d, ...p } : d)));
  const mergeUp = (i: number) => setDrafts(ds => {
    if (i === 0) return ds;
    const a = ds[i - 1], b = ds[i];
    const join = (x: string, y: string) => [x, y].filter(Boolean).join('\n');
    const next = ds.slice();
    next[i - 1] = { ...a, topics: join(a.topics, b.topics), examples: join(a.examples, b.examples), readings: join(a.readings, b.readings), tasks: join(a.tasks, b.tasks), outcome: [a.outcome, b.outcome].filter(Boolean).join(' '), start: a.start || b.start, due: b.due || a.due };
    next.splice(i, 1);
    return next;
  });

  const chosen = drafts.filter(d => d.include);
  const events = parsed?.events ?? [];

  const apply = async () => {
    if (!chosen.length) return;
    let fileMeta: Project['files'][number] | undefined;
    if (keepFile && file) {
      const id = uid();
      try { await set(`file:${id}`, file); fileMeta = { id, name: file.name, size: file.size, type: file.type, added: Date.now(), folder: 'Syllabus' }; } catch { /* storage full: skip keeping the copy */ }
    }
    const units = chosen.map(toUnit);
    const extra = (parsed?.tables ?? []).map((t, i) => (tabs[i] ? t : null)).filter(Boolean) as Parsed['tables'];
    const tableBlocks: Block[] = extra.map(t => ({ id: uid(), type: 'table', title: t.title, table: { columns: t.columns, rows: t.rows } }));
    if (tableBlocks.length) {
      if (units.length) units[0].blocks.push(...tableBlocks);
    }
    updateProject((x, s) => {
      x.units = replace ? units : [...x.units, ...units];
      if (addEvents) for (const e of events) if (!x.events.some(y => y.date === e.date && y.title === e.title)) x.events.push({ id: uid(), date: e.date, title: e.title });
      if (!x.description.trim() && parsed?.description) x.description = parsed.description;
      if (fileMeta) x.files.push(fileMeta);
      log(s, `Imported ${units.length} ${word.toLowerCase()}${units.length === 1 ? '' : 's'} from ${file?.name ?? 'a syllabus'}`, x.id);
    });
    onClose();
  };

  return (
    <Modal title="Import a syllabus" onClose={onClose}>
      <div className="col" style={{ gap: 14, minWidth: 0 }}>
        {!parsed && (
          <>
            <div className={`drop ${over ? 'over' : ''}`}
              onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={e => { e.preventDefault(); setOver(false); load(e.dataTransfer.files?.[0]); }}>
              <p className="pf" style={{ fontSize: 20 }}>{busy ? 'Reading your syllabus…' : 'Drop a syllabus here'}</p>
              <p className="muted" style={{ fontSize: 14, margin: '6px 0 14px' }}>PDF, Word (.docx) or plain text</p>
              <button className="btn" disabled={busy} onClick={() => input.current?.click()}>Choose a file</button>
              <input ref={input} type="file" hidden accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={e => { load(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            {error && <p role="alert" style={{ color: '#B4452B', fontSize: 14 }}>{error}</p>}
            <p className="muted" style={{ fontSize: 13 }}>The file is read inside your browser and isn’t uploaded anywhere. You’ll see and edit the result before anything is added.</p>
          </>
        )}

        {parsed && (
          <>
            <div className="col" style={{ gap: 4 }}>
              <span className="mono" style={{ fontSize: 12 }}>{file?.name}{parsed.courseTitle ? ` · ${parsed.courseTitle}` : ''}</span>
              <p style={{ fontSize: 15 }}>{parsed.method}</p>
              {parsed.confidence === 'low' && <p style={{ fontSize: 14, color: '#B4452B' }}>This one is a guess. Merge, rename or re-split below until it matches your course.</p>}
              {parsed.notes.map(n => <p key={n} className="muted" style={{ fontSize: 13 }}>{n}</p>)}
            </div>

            <div className="col" style={{ gap: 6, maxHeight: '38vh', overflow: 'auto' }}>
              {drafts.map((d, i) => (
                <div key={d.key} className="block" style={{ padding: 10, gap: 8, opacity: d.include ? 1 : 0.5 }}>
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <input type="checkbox" checked={d.include} onChange={e => patch(d.key, { include: e.target.checked })} aria-label={`Include ${d.title}`} />
                    <input className="inline an grow" style={{ fontSize: 18, minWidth: 0 }} value={d.title} onChange={e => patch(d.key, { title: e.target.value })} aria-label={`Title of ${word.toLowerCase()} ${i + 1}`} />
                    <button className="x" aria-label="Show details" onClick={() => setOpen(open === d.key ? null : d.key)}>{open === d.key ? '–' : '+'}</button>
                  </div>
                  <span className="muted" style={{ fontSize: 13 }}>
                    {split(d.topics).length} topic{split(d.topics).length === 1 ? '' : 's'}
                    {split(d.readings).length ? ` · ${split(d.readings).length} reading${split(d.readings).length === 1 ? '' : 's'}` : ''}
                    {split(d.tasks).length ? ` · ${split(d.tasks).length} task${split(d.tasks).length === 1 ? '' : 's'}` : ''}
                    {d.start && d.due ? ` · ${d.start} → ${d.due}` : d.due ? ` · due ${d.due}` : ''}
                  </span>
                  {open === d.key && (
                    <div className="col" style={{ gap: 8 }}>
                      <div className="row" style={{ gap: 12 }}>
                        <label className="lbl"><span>Start</span><input type="date" className="field" style={{ width: 'auto' }} value={d.start} onChange={e => patch(d.key, { start: e.target.value })} /></label>
                        <label className="lbl"><span>Due</span><input type="date" className="field" style={{ width: 'auto' }} value={d.due} onChange={e => patch(d.key, { due: e.target.value })} /></label>
                      </div>
                      <label className="lbl"><span>Topics (one per line)</span><textarea className="field" rows={4} value={d.topics} onChange={e => patch(d.key, { topics: e.target.value })} /></label>
                      <label className="lbl"><span>Projects &amp; practice</span><textarea className="field" rows={2} value={d.examples} onChange={e => patch(d.key, { examples: e.target.value })} /></label>
                      <label className="lbl"><span>Readings &amp; resources</span><textarea className="field" rows={2} value={d.readings} onChange={e => patch(d.key, { readings: e.target.value })} /></label>
                      <label className="lbl"><span>Assignments &amp; deadlines</span><textarea className="field" rows={2} value={d.tasks} onChange={e => patch(d.key, { tasks: e.target.value })} /></label>
                      {i > 0 && <button className="ghost" onClick={() => mergeUp(i)}>Merge into “{drafts[i - 1].title}”</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="row" style={{ gap: 8 }}>
              <span className="mono" style={{ fontSize: 12 }}>Not right?</span>
              <label className="row" style={{ gap: 6, fontSize: 14 }}>Re-split into
                <input type="number" className="field" min={2} max={20} style={{ width: 70, minHeight: 34 }} value={chunks} onChange={e => setChunks(Math.max(2, Math.min(20, Number(e.target.value) || 2)))} />
                {word.toLowerCase()}s
              </label>
              <button className="ghost" onClick={resplit}>Re-split</button>
              <button className="ghost" onClick={() => { setParsed(null); setLines(null); setFile(null); setDrafts([]); }}>Use another file</button>
            </div>

            <div className="col" style={{ gap: 6, borderTop: '1.5px dashed #CFC6B5', paddingTop: 12 }}>
              {project.units.length > 0 && (
                <div className="row">
                  <button className={`ob ${replace ? 'on' : ''}`} onClick={() => setReplace(true)}>Replace my {project.units.length} current {word.toLowerCase()}{project.units.length === 1 ? '' : 's'}</button>
                  <button className={`ob ${!replace ? 'on' : ''}`} onClick={() => setReplace(false)}>Add after them</button>
                </div>
              )}
              {replace && !isBlankDefault(project) && <p style={{ fontSize: 13, color: '#B4452B' }}>This will delete the {word.toLowerCase()}s you’ve already filled in.</p>}
              {events.length > 0 && <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={addEvents} onChange={e => setAddEvents(e.target.checked)} /> Add {events.length} assessment date{events.length === 1 ? '' : 's'} to the Planner</label>}
              {(parsed.tables ?? []).map((t, i) => (
                <label key={i} className="row" style={{ gap: 8, fontSize: 14 }}>
                  <input type="checkbox" checked={!!tabs[i]} onChange={e => setTabs(x => ({ ...x, [i]: e.target.checked }))} />
                  Also add the table “{t.title}” ({t.rows.length} rows) to the first {word.toLowerCase()}
                </label>
              ))}
              <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={keepFile} onChange={e => setKeepFile(e.target.checked)} /> Keep a copy of the file in Files (this browser only)</label>
            </div>
            <button className="btn" disabled={!chosen.length} onClick={apply}>Import {chosen.length} {word.toLowerCase()}{chosen.length === 1 ? '' : 's'}</button>
          </>
        )}
      </div>
    </Modal>
  );
}
