/// <reference lib="webworker" />
// Runs Python with Pyodide inside a Web Worker so a long or stuck program can be stopped.
let py: any = null;

async function init(indexURL: string) {
  if (!py) {
    const mod = await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`);
    py = await mod.loadPyodide({ indexURL });
  }
  return py;
}

self.onmessage = async (e: MessageEvent) => {
  const { code, stdin, indexURL } = e.data as { code: string; stdin: string[]; indexURL: string };
  const post = (type: string, text = '') => (self as any).postMessage({ type, text });
  try {
    if (!py) post('sys', 'Loading Python (first run downloads ~10 MB)…\n');
    const p = await init(indexURL);
    const lines = [...stdin];
    p.setStdout({ batched: (s: string) => post('out', s + '\n') });
    p.setStderr({ batched: (s: string) => post('err', s + '\n') });
    p.setStdin({ stdin: () => (lines.length ? lines.shift() : undefined) });
    await p.loadPackagesFromImports(code, { messageCallback: (m: string) => post('sys', m + '\n') });
    await p.runPythonAsync(code);
    post('done');
  } catch (err: any) {
    let msg = String(err?.message ?? err);
    if (msg.includes('EOFError')) msg += '\nTip: your program asked for input(). Type the answers in the Inputs box, one per line, then run again.';
    post('err', msg + '\n');
    post('done');
  }
};
