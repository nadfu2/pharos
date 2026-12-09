# Pharos

A project tracker for learning and creative projects that you can do with friends. Each project is a folder on a shelf. Inside it you get modules or stages with lesson-plan tables, a calendar and timeline, mini projects with an in-app Python runner, reflections, group chat, and Word-style documents. Add a friend, share a project with them, and you both edit it live.

## What it does

- **Shelf and projects.** Folders with their own tabs, such as Modules, Timeline, Planner, Files, Links, Mini projects, Reflections, Code, Docs, Roadmap and Sprint. You choose which tabs each project shows.
- **Accounts.** Sign up with an email and password, and pick a username. Your data follows you to any device.
- **Friends.** Add people by username. They accept or decline. Friends can send each other direct messages, with unread counts.
- **Shared projects.** Share a project with a friend from **About and people**. It appears on their shelf. Tasks, calendar, chat channels, roadmap and the rest update live for everyone.
- **Live documents.** The document editor lets several people type in the same document at once, with a coloured cursor per person.
- **Comments.** Select text in a shared document and add a comment. Others can reply, resolve or delete the thread.
- **Documents.** A Word-style editor: ribbon, ruler with draggable margins, page size and orientation, columns, headers and footers, page numbers, tables, pictures, find and replace, paragraph spacing. Save as PDF, Word (.docx) or Markdown.
- **Groups.** Chat channels with collapsible sub-channels. Voice channels are only a microphone test for now.
- **Python "Try it".** Runs in the browser with [Pyodide](https://pyodide.org) in a Web Worker. It is loaded from the jsDelivr CDN on first run (about 10 MB, then cached). Programs that use `input()` read from the Inputs box, one line per call. Stop ends a stuck program.
- **Syllabus import.** Reads a PDF, Word or .txt file in the browser and proposes modules for you to review.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

`npm run dev` runs only the front end. To use accounts, friends and shared projects locally you need the Worker and a local database:

```bash
npx wrangler d1 migrations apply pharos-db --local
npm run build
npx wrangler dev --local
```

`wrangler dev` serves the built app from `dist`, so run `npm run build` again after you change code. Wrangler uses the build output, not the source files.

## Deploy on Cloudflare (Workers)

Pharos needs a Worker (for accounts and live sharing), so deploy it as a Worker, not Pages.

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Import a repository** and pick this repo.
2. Build command: `npm run build`. Leave the deploy command as the default (`npx wrangler deploy`).
3. Every push to `main` redeploys automatically.

`wrangler.jsonc` binds the D1 database, the `ROOMS` Durable Object and serves `index.html` for app links such as `/p/<id>/modules` so refreshing works.

**Database migrations are not run by the deploy.** After adding a file to `migrations/`, apply it to the live database yourself:

```bash
npx wrangler d1 migrations apply pharos-db --remote
```

Apply it before (or right after) pushing code that needs the new tables. The Durable Object class itself is set up by the `migrations` entry in `wrangler.jsonc` when the Worker deploys.

## How the pieces fit together

**Accounts and saving (Cloudflare Workers + D1).** `worker/index.ts` handles sign-up, log-in and saved data, with a D1 database called `pharos-db`. The schema is in `migrations/`.

- Passwords are hashed with PBKDF2-SHA256 (100,000 rounds, random salt) and are never stored in plain text.
- Log-in sessions use a random token in an HttpOnly, Secure, SameSite=Lax cookie. Only a hash of the token is stored.
- After 5 wrong passwords an account is locked for 15 minutes.
- Each person's folders, goals and docs are saved to the database as one JSON document. D1 allows at most 2,000,000 bytes per row, so pictures inside documents are shrunk before they are stored. Uploaded **files** stay in the browser they were uploaded from.

**Friends and messages.** Tables `friendships`, `dm_messages` and `dm_reads` (migration `0002`). Only friends can message each other. Requests and messages are checked on the server.

**Shared projects.** Tables `shared_projects` and `project_members` (migration `0003`) record who belongs to which project. The project's content lives in a Durable Object (`worker/room.ts`), one per shared project:

- The content is a [Yjs](https://yjs.dev) document, so edits from several people merge instead of overwriting each other.
- The Worker only opens a connection for signed-in members and checks the request's origin.
- Changes are saved in the Durable Object's own SQLite storage and merged into one snapshot every so often.
- In the app, `src/shared/sync.tsx` keeps each person's project data and the room in step. Plain fields are saved one by one. Lists such as tasks, events and chat are saved item by item, so two people adding items at the same time both keep theirs. Document text is saved separately for each document.

Free-plan note: each WebSocket message counts toward Cloudflare's Durable Object allowance, which is plenty for a few friends but not unlimited.

## Known limits

- Uploaded files stay on the device that added them, so people you share a project with don't see them.
- Voice channels are a local microphone test. There are no calls between people yet.
- Comments work in shared projects only.
- Edits made while offline in a shared project can be lost when you reconnect.
- Group chat messages in a project you did not share stay private to your account.
- The table of contents in a document is a snapshot, and Word export does not embed webp or svg pictures (a placeholder is shown).
- The page-edge lines in the editor are approximate. Page breaks in the PDF and Word output are the real ones.
- Scanned (image-only) PDFs and old .doc files cannot be imported as syllabi.
- The layout is not yet designed for phones.

## Next ideas

- Mobile layouts (mockups are done)
- Real voice calls between friends
- Upload files to Cloudflare R2 so they follow you across devices
- Password reset and email verification (needs an email service)
- GitHub sign-in to pick repos and pull code into docs
- Board and calendar views for tables, and more languages in the runner

## Code map

| Path | What |
|---|---|
| `worker/index.ts` | API: accounts, state, friends, messages, shared projects |
| `worker/room.ts` | Durable Object that holds a shared project's live document |
| `migrations/` | D1 database schema, in order |
| `src/store.tsx` | Data types, saving, helpers |
| `src/shared/` | Live sync (`sync.tsx`), the share box (`PeopleBox.tsx`) and comments (`CommentsPanel.tsx`) |
| `src/pages/` | Home, Friends, Groups and each project tab |
| `src/doc/` | Document editor: ribbon, ruler, page setup, extensions, printing |
| `src/lib/exporters.ts` | Word and Markdown export |
| `src/lib/extract.ts`, `src/lib/syllabus.ts` | Reading PDF and Word files and turning lines into modules |
| `src/py/`, `src/code.tsx` | Pyodide runner (Web Worker) and the code editor with its console |
| `src/seed.ts` | Sample data on first open |
| `src/styles.css` | Colours, fonts and layout |

## Check your changes

```bash
npm run typecheck
npm run build
```
