import { useEffect, useRef, useState } from 'react';
import { runPython, stopPython, type PyEvent } from './py/runner';

/** Plain code editor: line numbers, Tab inserts 4 spaces. */
export function CodeEditor({ value, onChange, minHeight = 320 }: { value: string; onChange: (v: string) => void; minHeight?: number }) {
  const gutter = useRef<HTMLDivElement>(null);
  const n = value.split('\n').length;
  return (
    <div className="editor">
      <div className="gutter" ref={gutter} aria-hidden="true" style={{ overflow: 'hidden' }}>
        {Array.from({ length: n }, (_, i) => i + 1).join('\n')}
      </div>
      <textarea
        spellCheck={false} value={value} style={{ minHeight }} aria-label="Code"
        onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const t = e.currentTarget; const s = t.selectionStart; const end = t.selectionEnd;
            const next = value.slice(0, s) + '    ' + value.slice(end);
            onChange(next);
            requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 4; });
          }
        }}
      />
    </div>
  );
}

type Line = { kind: PyEvent['type']; text: string };

/** "Try it" console: runs Python in the app with Pyodide. */
export function PyConsole({ code }: { code: string }) {
  const [out, setOut] = useState<Line[]>([]);
  const [running, setRunning] = useState(false);
  const [inputs, setInputs] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, [out]);
  useEffect(() => () => { if (running) stopPython(); }, [running]);

  const run = () => {
    setOut([]); setRunning(true);
    const stdin = inputs.length ? inputs.split('\n') : [];
    runPython(code, stdin, e => {
      if (e.type === 'done') { setRunning(false); return; }
      setOut(o => [...o, { kind: e.type, text: e.text }]);
    });
  };
  const stop = () => { stopPython(); setRunning(false); setOut(o => [...o, { kind: 'sys', text: '■ Stopped\n' }]); };

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row">
        {!running ? <button className="btn" onClick={run}>▶ Run</button> : <button className="btn" onClick={stop}>■ Stop</button>}
        <button className="ob" onClick={() => setOut([])}>Clear</button>
        <span className="mono muted" style={{ fontSize: 12 }}>Python in your browser (Pyodide)</span>
      </div>
      <label className="lbl"><span>Inputs for input(), one per line</span>
        <textarea className="field code" rows={2} value={inputs} onChange={e => setInputs(e.target.value)} placeholder="e.g. 20" />
      </label>
      <div className="console" ref={box} aria-live="polite">
        {out.length === 0 && !running && <span className="sys">Press Run to try it.</span>}
        {out.map((l, i) => <span key={i} className={l.kind === 'err' ? 'err' : l.kind === 'sys' ? 'sys' : ''}>{l.text}</span>)}
        {running && <span className="sys">…</span>}
      </div>
    </div>
  );
}
