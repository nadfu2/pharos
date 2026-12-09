# Pharos

A project tracker for learning and creative projects: a shelf of folders, modules or stages with lesson-plan tables, a calendar, files, mini projects with an in-app Python runner, reflections, and Word-style documents.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

## Deploy on Cloudflare (Workers)

Pharos now needs a Worker (for accounts), so deploy it as a Worker, not Pages.

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Import a repository** and pick this repo.
2. Build command: `npm run build`. Leave the deploy command as the default (`npx wrangler deploy`).
3. Every push to `main` redeploys automatically.

`wrangler.jsonc` binds the D1 database and serves `index.html` for app links such as `/p/<id>/modules` so refreshing works.

## Accounts and saving (Cloudflare Workers + D1)

Sign-up, log-in and saved data run on a Cloudflare Worker (`worker/index.ts`) with a D1 database called `pharos-db` (schema in `migrations/`).

- Passwords are hashed with PBKDF2-SHA256 (100,000 rounds, random salt) and are never stored in plain text.
- Log-in sessions use a random token in an HttpOnly, Secure, SameSite=Lax cookie. Only a hash of the token is stored.
- After 5 wrong passwords an account is locked for 15 minutes.
- Each person's folders, goals, docs, etc. are saved to the database as one JSON document (max about 1.5 MB). Uploaded **files** stay in the browser they were uploaded from.

Local development with the real Worker and a local database:

```bash
npx wrangler d1 migrations apply pharos-db --local
npm run dev
```

Production database: apply new migrations with `npx wrangler d1 migrations apply pharos-db --remote`.

## Importing a syllabus

On a folder's Modules tab, **Import syllabus** reads a PDF, Word (.docx) or .txt file **in the browser** (nothing is uploaded) and proposes modules. You review and edit them before anything is added.

It looks for structure in this order and says which one it used: a schedule table (Week | Date | Topic | Reading | Due), headings like "Week 3" or "Module 2", dated lines, the file's own section headings, numbered lists. If none fit it cuts the topic lines into even modules and marks the result as a guess. It also picks out assessment dates for the Planner. Limits: scanned (image-only) PDFs and old .doc files can't be read, and it can't understand meaning, only layout and wording.

## How it works right now

- **Data** is saved to your account (see above) and cached in the browser. Uploaded files are kept in the browser's IndexedDB on that device only.
- **Python "Try it"** runs with [Pyodide](https://pyodide.org) (v314.0.8) in a Web Worker, loaded from the jsDelivr CDN on first run (~10 MB, then cached). Programs that use `input()` read from the Inputs box, one line per call. Stop ends a stuck program.
- **Docs** use TipTap. Save as PDF (browser print → Save as PDF), Word (.docx) or Markdown.
- **Friends and discussion** are still personal to your own account (labels and notes). Real friend invites and shared folders come next.

## Next round

- Friend invites and shared folders (the account system is in place; usernames are ready for friend search)
- Password reset and email verification (needs an email service)
- Upload files to Cloudflare R2 so they follow you across devices
- Live co-editing and comments on docs
- GitHub sign-in to pick repos and pull code into docs
- Board and calendar views for tables; more languages in the runner
- Desktop app wrapper (Tauri or Electron)

## Code map

- `src/lib/extract.ts` reads PDF (pdf.js) and Word (mammoth) into lines; `src/lib/syllabus.ts` turns lines into modules; `src/pages/SyllabusImport.tsx` is the review screen.


| Path | What |
|---|---|
| `src/store.tsx` | Data types, saving, helpers |
| `src/seed.ts` | Sample data on first open |
| `src/pages/` | Home, Friends and each project tab |
| `src/py/` | Pyodide runner (Web Worker) |
| `src/code.tsx` | Code editor and Try-it console |
| `src/lib/exporters.ts` | Word and Markdown export |
| `src/styles.css` | Colours, fonts and layout |
