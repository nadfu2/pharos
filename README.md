# Pharos

A project tracker for learning and creative projects: a shelf of folders, modules or stages with lesson-plan tables, a calendar, files, mini projects with an in-app Python runner, reflections, and Word-style documents.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

## Deploy on Cloudflare Pages

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Pages → Connect to Git** and pick this repo.
2. Build settings:
   - Framework preset: **React (Vite)** (or None)
   - Build command: `npm run build`
   - Build output directory: `dist`
3. Save and deploy. Every push to `main` redeploys automatically.

There's no `404.html` in the build, so Cloudflare Pages treats it as a single-page app and links such as `/p/<id>/modules` work when refreshed.

## How it works right now

- **Data** saves in your browser (localStorage; uploaded files in IndexedDB). It's per device and per browser. Clearing site data erases it.
- **Python "Try it"** runs with [Pyodide](https://pyodide.org) (v314.0.8) in a Web Worker, loaded from the jsDelivr CDN on first run (~10 MB, then cached). Programs that use `input()` read from the Inputs box, one line per call. Stop ends a stuck program.
- **Docs** use TipTap. Save as PDF (browser print → Save as PDF), Word (.docx) or Markdown.
- **Friends and discussion** are local for now.

## Next round

- Accounts, friends and sharing (e.g. Supabase auth + database)
- Live co-editing and comments on docs
- GitHub sign-in to pick repos and pull code into docs
- Board and calendar views for tables; more languages in the runner
- Desktop app wrapper (Tauri or Electron)

## Code map

| Path | What |
|---|---|
| `src/store.tsx` | Data types, saving, helpers |
| `src/seed.ts` | Sample data on first open |
| `src/pages/` | Home, Friends and each project tab |
| `src/py/` | Pyodide runner (Web Worker) |
| `src/code.tsx` | Code editor and Try-it console |
| `src/lib/exporters.ts` | Word and Markdown export |
| `src/styles.css` | Colours, fonts and layout |
