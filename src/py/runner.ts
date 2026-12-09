// Pyodide version is pinned so the JS loader and the WebAssembly files always match.
export const PYODIDE_VERSION = '314.0.8';
// VITE_PYODIDE_URL lets you self-host the files; by default they come from the jsDelivr CDN.
const INDEX_URL: string = import.meta.env.VITE_PYODIDE_URL || `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

export type PyEvent = { type: 'out' | 'err' | 'sys' | 'done'; text: string };

let worker: Worker | null = null;
const make = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

export function runPython(code: string, stdin: string[], onEvent: (e: PyEvent) => void) {
  if (!worker) worker = make();
  worker.onmessage = (e: MessageEvent<PyEvent>) => onEvent(e.data);
  worker.onerror = e => { onEvent({ type: 'err', text: `Worker error: ${e.message}\n` }); onEvent({ type: 'done', text: '' }); };
  worker.postMessage({ code, stdin, indexURL: INDEX_URL });
}

/** Stops a running program. The next run starts a fresh Python. */
export function stopPython() {
  worker?.terminate();
  worker = null;
}
