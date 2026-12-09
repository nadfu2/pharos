import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { del, get, set } from 'idb-keyval';
import { uid, useProject, type FileMeta } from '../store';
import { download } from '../ui';

type Sort = 'newest' | 'name' | 'type' | 'size';
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const ext = (f: FileMeta) => (f.name.includes('.') ? f.name.split('.').pop()!.toUpperCase() : 'FILE');

export default function Files() {
  const { pid } = useParams();
  const { project: p, updateProject, log } = useProject(pid);
  const [sort, setSort] = useState<Sort>('newest');
  const [folder, setFolder] = useState('All');
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!p) return null;

  const folders = ['All', ...Array.from(new Set(p.files.map(f => f.folder)))];
  const shown = p.files.filter(f => folder === 'All' || f.folder === folder).sort((a, b) =>
    sort === 'newest' ? b.added - a.added : sort === 'name' ? a.name.localeCompare(b.name) : sort === 'size' ? b.size - a.size : ext(a).localeCompare(ext(b)));

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    const metas: FileMeta[] = [];
    for (const file of Array.from(list)) {
      const id = uid();
      await set(`file:${id}`, file); // stored in this browser's IndexedDB
      metas.push({ id, name: file.name, size: file.size, type: file.type, added: Date.now(), folder: folder === 'All' ? 'General' : folder });
    }
    updateProject((x, s) => { x.files.push(...metas); log(s, `Uploaded ${metas.length} file${metas.length > 1 ? 's' : ''}`, x.id); });
    setBusy(false);
  };
  const open = async (f: FileMeta, save: boolean) => {
    const blob = await get<Blob>(`file:${f.id}`);
    if (!blob) { alert('This file is missing from this browser.'); return; }
    if (save) download(blob, f.name);
    else { const url = URL.createObjectURL(blob); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  };
  const remove = async (f: FileMeta) => {
    if (!confirm(`Delete ${f.name}?`)) return;
    await del(`file:${f.id}`);
    updateProject(x => { x.files = x.files.filter(y => y.id !== f.id); });
  };

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className={`drop ${over ? 'over' : ''}`}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
        <span className="an" style={{ fontSize: 24 }}>{busy ? 'Saving…' : 'Drop files here'}</span>
        <div className="muted" style={{ margin: '6px 0 12px' }}>or</div>
        <button className="btn" onClick={() => input.current?.click()}>Choose files</button>
        <input ref={input} type="file" multiple hidden onChange={e => { upload(e.target.files); e.target.value = ''; }} />
      </div>

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="chips">
          {folders.map(f => <button key={f} className={`ob ${folder === f ? 'on' : ''}`} onClick={() => setFolder(f)}>{f}</button>)}
          <NewFolder onAdd={name => setFolder(name)} />
        </div>
        <label className="row mono">Sort
          <select className="field" style={{ width: 'auto' }} value={sort} onChange={e => setSort(e.target.value as Sort)}>
            <option value="newest">Newest</option><option value="name">Name</option><option value="type">Type</option><option value="size">Size</option>
          </select>
        </label>
      </div>

      {shown.length === 0 ? <div className="empty">{folder === 'All' ? 'No files yet.' : `Nothing in ${folder} yet. Uploads go into the folder you have selected.`}</div> : (
        <table className="tbl" style={{ background: '#fff' }}>
          <thead><tr><th style={{ padding: 8 }} className="mono">Name</th><th style={{ padding: 8 }} className="mono">Folder</th><th style={{ padding: 8 }} className="mono">Size</th><th style={{ padding: 8 }} className="mono">Added</th><th /></tr></thead>
          <tbody>
            {shown.map(f => (
              <tr key={f.id}>
                <td style={{ padding: 8 }}>
                  <button onClick={() => open(f, false)} className="row" style={{ border: 0, background: 'none', cursor: 'pointer', flexWrap: 'nowrap', textAlign: 'left' }}>
                    <span className="mono" style={{ fontSize: 10.5, border: '1.5px solid #2A2520', padding: '2px 4px', minWidth: 40, textAlign: 'center' }}>{ext(f)}</span>{f.name}
                  </button>
                </td>
                <td style={{ padding: 4 }}>
                  <select className="field" style={{ minHeight: 32 }} value={f.folder} onChange={e => updateProject(x => { x.files.find(y => y.id === f.id)!.folder = e.target.value; })}>
                    {Array.from(new Set(['General', ...folders.slice(1), f.folder])).map(o => <option key={o}>{o}</option>)}
                  </select>
                </td>
                <td style={{ padding: 8 }} className="mono">{kb(f.size)}</td>
                <td style={{ padding: 8 }} className="mono">{new Date(f.added).toLocaleDateString('en-GB')}</td>
                <td style={{ padding: 4, whiteSpace: 'nowrap' }}>
                  <button className="x" title="Download" aria-label={`Download ${f.name}`} onClick={() => open(f, true)}>⤓</button>
                  <button className="x" title="Delete" aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <span className="muted" style={{ fontSize: 13 }}>Files are kept in this browser on this device for now.</span>
    </div>
  );
}

function NewFolder({ onAdd }: { onAdd: (n: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  if (!editing) return <button className="ghost" onClick={() => setEditing(true)}>+ Folder</button>;
  const done = () => { if (name.trim()) onAdd(name.trim()); setEditing(false); setName(''); };
  return <input className="field" style={{ width: 160, minHeight: 36 }} autoFocus value={name} placeholder="Folder name" onChange={e => setName(e.target.value)} onBlur={done} onKeyDown={e => e.key === 'Enter' && done()} />;
}
