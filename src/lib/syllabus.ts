/**
 * Reads the text of a syllabus (as lines) and works out how to divide it into modules.
 * It is rule-based and runs in the browser: nothing is sent anywhere. The result is
 * always shown to the user for review before it is imported.
 */

export interface Line {
  text: string;
  /** Heading level when the source file marks it (Word styles / larger PDF text). */
  heading?: 1 | 2 | 3;
  bullet?: boolean;
  /** Table row or columns that line up on the page. */
  cells?: string[];
  /** Left edge of each cell (PDF only), used to line wrapped table text up with its column. */
  xs?: number[];
}

export interface ParsedUnit {
  title: string;
  topics: string[];
  readings: string[];
  tasks: string[];
  outcome: string;
  /** YYYY-MM-DD */
  due?: string;
}
export interface ParsedEvent { title: string; date: string }
export interface Parsed {
  courseTitle?: string;
  description?: string;
  units: ParsedUnit[];
  events: ParsedEvent[];
  /** Plain-words explanation of how the split was found. */
  method: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string[];
}

// ───────────────────────── dates ─────────────────────────

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ORD = '(?:st|nd|rd|th)?';

interface RawDate { y?: number; m: number; d: number; ambiguous?: boolean }
interface DateHit { start: RawDate; end?: RawDate; index: number; length: number }

const pad = (n: number) => String(n).padStart(2, '0');
const validMD = (m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31;
const yr = (s?: string) => (s ? (s.length === 2 ? 2000 + Number(s) : Number(s)) : undefined);

/** Finds the first date in a piece of text (and the end of a range such as "22–26 Sep"). */
export function findDate(text: string): DateHit | null {
  const cands: DateHit[] = [];
  const push = (m: RegExpExecArray, start: RawDate, tail?: RegExp) => {
    let end: RawDate | undefined; let length = m[0].length;
    if (tail) {
      const rest = text.slice(m.index + m[0].length);
      const t = tail.exec(rest);
      if (t) { end = { ...start, d: Number(t[1]) }; length += t[0].length; }
    }
    cands.push({ start, end, index: m.index, length });
  };
  let m: RegExpExecArray | null;

  const iso = /\b(20\d\d)-(\d{2})-(\d{2})\b/g;
  while ((m = iso.exec(text))) if (validMD(+m[2], +m[3])) push(m, { y: +m[1], m: +m[2], d: +m[3] });

  // "Sep 22", "September 22nd, 2026", also "Sep 22–26"
  const md = new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})${ORD}(?:,?\\s+(20\\d\\d))?(?![\\d:])`, 'gi');
  while ((m = md.exec(text))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    if (validMD(mo, +m[2])) push(m, { y: yr(m[3]), m: mo, d: +m[2] }, /^\s*(?:–|—|-|to)\s*(\d{1,2})(?![\d:/.])/);
  }
  // "22 Sep", "22nd of September 2026", also "22–26 Sep"
  const dm = new RegExp(`\\b(\\d{1,2})${ORD}(?:\\s*(?:–|—|-|to)\\s*(\\d{1,2})${ORD})?\\s+(?:of\\s+)?${MONTH_RE}\\b\\.?(?:,?\\s+(20\\d\\d))?`, 'gi');
  while ((m = dm.exec(text))) {
    const mo = MONTHS.indexOf(m[3].slice(0, 3).toLowerCase()) + 1;
    if (!validMD(mo, +m[1])) continue;
    const start: RawDate = { y: yr(m[4]), m: mo, d: +m[1] };
    cands.push({ start, end: m[2] && validMD(mo, +m[2]) ? { ...start, d: +m[2] } : undefined, index: m.index, length: m[0].length });
  }
  // 22/09/2026, 22/09, 22.09.2026 (day first, as in the UK; month first only if that is the only valid reading)
  const num = /(?<![\d./])(\d{1,2})([/.])(\d{1,2})(?:\2(\d{2}|\d{4}))?(?![\d/])/g;
  while ((m = num.exec(text))) {
    if (m[2] === '.' && !m[4]) continue; // "3.1" is a section number, not a date
    const a = +m[1], b = +m[3];
    let d = a, mo = b, ambiguous = false;
    if (!validMD(mo, d)) { if (validMD(a, b)) { mo = a; d = b; } else continue; }
    else if (a <= 12 && b <= 12 && a !== b) ambiguous = true;
    cands.push({ start: { y: yr(m[4]), m: mo, d, ambiguous }, index: m.index, length: m[0].length });
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.index - b.index);
  return cands[0];
}

/** Turns raw dates into YYYY-MM-DD, carrying the year forward (Dec → Jan rolls over). */
class DateResolver {
  year: number; assumed = false; ambiguous = false; private prev?: Date;
  constructor(year: number | undefined) { this.assumed = year === undefined; this.year = year ?? new Date().getFullYear(); }
  resolve(r: RawDate): string {
    if (r.ambiguous) this.ambiguous = true;
    let y = r.y ?? this.year;
    if (r.y === undefined && this.prev) {
      const t = new Date(y, r.m - 1, r.d);
      if (t.getTime() < this.prev.getTime() - 120 * 86400000) y += 1;
    }
    if (r.y !== undefined) this.year = r.y;
    const d = new Date(y, r.m - 1, r.d);
    if (d.getMonth() !== r.m - 1) return ''; // e.g. 31 Feb
    if (r.y === undefined) this.year = y;
    this.prev = d;
    return `${y}-${pad(r.m)}-${pad(r.d)}`;
  }
}

const addDays = (ymd: string, n: number) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};

/** Removes the first date from a string, with any dash or bracket left around it. */
function stripDate(text: string): string {
  const h = findDate(text);
  if (!h) return text;
  return (text.slice(0, h.index) + ' ' + text.slice(h.index + h.length)).replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').replace(/^[\s:–—\-,.|/]+|[\s:–—\-,.|/]+$/g, '');
}

// ───────────────────────── vocabulary ─────────────────────────

const ADMIN = /\b(grad(?:e|ing)s?|marking|assessment (?:policy|criteria|weighting|breakdown)|polic(?:y|ies)|academic (?:integrity|honesty|misconduct)|plagiari[sz]m|attendance|office hours?|contact|instructors?|lecturers?|teaching (?:staff|team|assistants?)|teaching assistants?|prerequisites?|co-?requisites?|text ?books?|required (?:text|materials?|reading)|reading list|accessib\w+|disabilit\w+|late (?:work|submissions?|penalt\w+)|extensions?|mitigating|conduct|communication|course (?:description|overview|aims?|information|details)|about (?:the|this) course|overview|aims?|learning (?:outcomes?|objectives?)|objectives?|outcomes?|introduction|welcome|schedule of|how to|support|wellbeing|well-being|technology|equipment|software|references|bibliography|feedback|evaluation|appendix|disclaimer|copyright|safety|ethics)\b/i;
const SCHEDULE_MARK = /^(?:(?:weekly |course |class |lecture |teaching |module |unit )?(?:schedule|outline|calendar|timetable|programme|program|plan|syllabus|content|contents|topics)(?: of (?:topics|study))?|schedule of topics|what we(?:'|’)ll cover|week by week|week-by-week)\s*:?$/i;

const TASK_START = /^(?:(?:due|deadline)\b|(?:assignment|assignments|homework|hw|quiz|quizzes|lab|lab report|project|essay|report|problem set|pset|worksheet|test|exam|presentation|coursework)\s*(?:#?\d+\b|:)|(?:mid-?term|final)\b|submit\b|submission\b|deliverables?\b)/i;
const TASK_WORD = /\b(assignments?|homework|quiz(?:zes)?|exams?|mid-?terms?|final|tests?|labs?|projects?|essays?|reports?|submi(?:t|ssion)|deliverables?|problem sets?|coursework|presentations?|deadline|due)\b/i;
const READ_START = /^(?:(?:required |recommended |suggested |further )?(?:readings?|texts?|resources?|slides|video|watch|listen)\s*:|chapters?\s+\d|ch\.?\s*\d|pp?\.\s*\d|pages?\s+\d|textbook\b)/i;

// Order matters: when a file uses several of these, the earlier one is the course structure (chapters are usually just textbook references)
const KEYWORDS = ['module', 'unit', 'week', 'session', 'lecture', 'part', 'topic', 'stage', 'phase', 'block', 'chapter', 'lesson', 'class'];
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const UNIT_LINE = new RegExp(`^(${KEYWORDS.join('|')}|wk)s?\\.?\\s*#?\\s*(\\d{1,2}|[ivx]{1,4})(?:\\s*(?:–|—|-|to|&|and)\\s*(\\d{1,2}))?\\b(?![/:]\\d)\\s*(.*)$`, 'i');

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s•·▪◦●○■□✓*\-–—>]+/, '').trim();
const cap = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const isBullet = (l: Line) => !!l.bullet || /^[•·▪◦●○■□\-–—*]\s+/.test(l.text);
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

const emptyUnit = (title: string): ParsedUnit => ({ title, topics: [], readings: [], tasks: [], outcome: '' });

// ───────────────────────── clean-up ─────────────────────────

export function normalise(input: Line[]): Line[] {
  let lines = input
    .map(l => ({ ...l, text: l.text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim(), cells: l.cells?.map(c => c.replace(/\s+/g, ' ').trim()) }))
    .filter(l => l.text && !/^(?:page\s+)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i.test(l.text));

  // Running headers/footers repeat on every page
  const freq = new Map<string, number>();
  for (const l of lines) freq.set(l.text, (freq.get(l.text) || 0) + 1);
  lines = lines.filter(l => !((freq.get(l.text) || 0) >= 3 && l.text.length >= 8 && !l.cells && !UNIT_LINE.test(l.text) && !isBullet(l)));

  // Join lines that PDF layout wrapped mid-sentence
  const out: Line[] = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    if (prev && !l.cells && !prev.cells && !l.heading && !prev.heading && !l.bullet && /^[a-z(]/.test(l.text) && !/[:.;!?]$/.test(prev.text) && !UNIT_LINE.test(l.text)) {
      prev.text += ' ' + l.text;
    } else out.push(l);
  }
  return out;
}

// ───────────────────────── strategies ─────────────────────────

interface Ctx { lines: Line[]; resolver: DateResolver; notes: string[] }

/** Sort a block of lines into topics, readings and tasks. */
function fillUnit(u: ParsedUnit, body: Line[], events: ParsedEvent[], resolver: DateResolver) {
  let mode: 'topics' | 'readings' | 'tasks' | 'outcome' = 'topics';
  const outcome: string[] = [];
  for (const l of body) {
    if (l.cells && l.cells.length > 1) { u.topics.push(cap(clean(l.cells.filter(Boolean).join(' – ')), 200)); continue; }
    let t = clean(l.text);
    if (!t) continue;
    const label = /^(readings?|required|recommended|resources?|materials?|preparation|pre-?class)\s*:?\s*$/i.test(t) ? 'readings'
      : /^(assignments?|homework|due|deliverables?|tasks?|assessments?|deadlines?)\s*:?\s*$/i.test(t) ? 'tasks'
      : /^(topics?|content|covered|agenda|we will cover|this (?:week|module|unit))\s*:?\s*$/i.test(t) ? 'topics'
      : /^(objectives?|outcomes?|learning (?:objectives?|outcomes?)|goals?|by the end)\b.{0,40}:?\s*$/i.test(t) ? 'outcome' : null;
    if (label) { mode = label; continue; }
    // "Reading: Chapter 3", "Due: Friday"
    const inline = /^(readings?|topics?|due|assignments?|homework|quiz|lab|project|objectives?|outcomes?)\s*:\s*(.+)$/i.exec(t);
    let kind = mode;
    if (inline) {
      const k = inline[1].toLowerCase();
      kind = k.startsWith('read') ? 'readings' : k.startsWith('topic') ? 'topics' : /^(objective|outcome)/.test(k) ? 'outcome' : 'tasks';
      t = kind === 'tasks' && !/^(due|assign|homework)/.test(k) ? `${inline[1][0].toUpperCase()}${inline[1].slice(1).toLowerCase()}: ${inline[2]}` : inline[2];
    } else if (mode === 'topics') {
      if (READ_START.test(t)) kind = 'readings';
      else if (TASK_START.test(t) || /\bdue\b/i.test(t)) kind = 'tasks';
    }
    t = cap(t, 220);
    if (kind === 'outcome') outcome.push(t);
    else if (kind === 'readings') u.readings.push(t);
    else if (kind === 'tasks') { u.tasks.push(t); addEvent(events, t, resolver); }
    else u.topics.push(t);
  }
  if (outcome.length) u.outcome = cap(outcome.join(' '), 400);
}

function addEvent(events: ParsedEvent[], text: string, resolver: DateResolver) {
  if (!TASK_WORD.test(text)) return;
  const h = findDate(text);
  if (!h) return;
  const date = resolver.resolve(h.end ?? h.start);
  if (!date) return;
  const title = cap(stripDate(text).replace(/^(?:due|deadline)\s*[:\-–—]?\s*/i, '').trim() || text, 70);
  if (!events.some(e => e.date === date && e.title === title)) events.push({ title, date });
}

/** A schedule laid out as a table: Week | Date | Topic | Reading … */
function fromTable(ctx: Ctx): { units: ParsedUnit[]; events: ParsedEvent[]; label: string } | null {
  const { lines, resolver } = ctx;
  const HEAD = /^(week|wk|module|unit|session|lecture|class|lesson|date|dates|when|topic|topics|content|contents|theme|subject|title|chapter|reading|readings|resources|materials|assignment|assignments|due|assessment|deliverable|homework|lab|activity|activities|description|no\.?|#)\b/i;
  let best: { units: ParsedUnit[]; events: ParsedEvent[]; label: string } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const c = lines[i].cells;
    if (!c || c.length < 2 || c.filter(x => HEAD.test(x)).length < 2) continue;
    const head = c.map(x => x.toLowerCase());
    const col = (re: RegExp) => head.findIndex(h => re.test(h));
    const numCol = col(/^(week|wk|module|unit|session|lecture|class|lesson|no\.?|#)/);
    const dateCol = col(/^(date|dates|when)/);
    let topicCol = col(/^(topic|topics|content|contents|theme|subject|title|description|lecture|session|class|lesson|chapter)/);
    if (topicCol === numCol) topicCol = col(/^(topic|topics|content|contents|theme|subject|title|description)/);
    const readCol = col(/^(reading|readings|resources|materials|preparation|text)/);
    const taskCol = col(/^(assignment|assignments|due|assessment|deliverable|homework|lab|task|activity|activities)/);
    if (topicCol < 0 && numCol >= 0) topicCol = head.findIndex((_, k) => k !== numCol && k !== dateCol && k !== readCol && k !== taskCol);
    if (topicCol < 0) continue;

    // collect body rows; for PDFs, wrapped text arrives as extra lines that must go into the row above
    const hx = lines[i].xs;
    const rows: string[][] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j];
      if (!l.cells) { if (hx && rows.length && !l.heading && !isBullet(l) && l.text.length < 120 && false) continue; break; }
      let row: string[];
      if (hx && l.xs) {
        row = head.map(() => '');
        l.cells.forEach((txt, k) => {
          let idx = 0;
          for (let q = 0; q < hx.length; q++) if (l.xs![k] + 4 >= hx[q]) idx = q;
          row[idx] = row[idx] ? row[idx] + ' ' + txt : txt;
        });
      } else row = head.map((_, k) => l.cells![k] ?? '');
      // continuation line: the "week"/"date" cell is empty or absent
      const keyCells = [numCol, dateCol].filter(k => k >= 0);
      const isCont = hx && rows.length && keyCells.length && keyCells.every(k => !row[k]);
      if (isCont) row.forEach((txt, k) => { if (txt) rows[rows.length - 1][k] = (rows[rows.length - 1][k] + ' ' + txt).trim(); });
      else rows.push(row);
    }
    if (rows.length < 2) continue;

    const word = numCol >= 0 ? (/^(\w+)/.exec(head[numCol])?.[1] ?? 'Week') : '';
    const label = word ? word[0].toUpperCase() + word.slice(1) : '';
    const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
    rows.forEach((r, k) => {
      const topic = clean(r[topicCol] || '');
      const numRaw = numCol >= 0 ? clean(r[numCol] || '') : '';
      const n = /^\D*(\d{1,2})/.exec(numRaw)?.[1];
      if (!topic && !numRaw) return;
      const title = topic ? (n && numCol !== topicCol && !/^(week|module|unit|session|lecture|class|lesson)\b/i.test(topic) ? `${label} ${n}: ${topic}` : topic) : numRaw || `${label} ${k + 1}`;
      const u = emptyUnit(cap(title, 90));
      const pieces = topic.split(/\s*[;•\n]\s*/).filter(Boolean);
      const commas = topic.split(/,\s*(?:and\s+)?/).filter(Boolean);
      if (pieces.length > 1) { u.title = cap(`${n ? `${label} ${n}: ` : ''}${pieces[0]}`, 90); u.topics = pieces.map(p => cap(p, 200)); }
      else if (commas.length >= 3 && topic.length < 160 && commas.every(p => p.length < 45)) u.topics = commas;
      else if (topic) u.topics = [cap(topic, 200)];
      if (readCol >= 0 && r[readCol]) u.readings = r[readCol].split(/\s*[;•\n]\s*/).filter(Boolean).map(x => cap(clean(x), 200));
      if (taskCol >= 0 && r[taskCol] && !/^[-–—n\/a.]*$/i.test(clean(r[taskCol]))) {
        u.tasks = [cap(clean(r[taskCol]), 200)];
        addEvent(events, u.tasks[0], resolver);
      }
      if (dateCol >= 0 && r[dateCol]) {
        const h = findDate(r[dateCol]);
        if (h) { const d = resolver.resolve(h.end ?? h.start); if (d) u.due = !h.end && /^(week|wk)/i.test(label) ? addDays(d, 6) : d; }
      }
      units.push(u);
    });
    if (units.length >= 2 && (!best || units.length > best.units.length)) best = { units, events, label: label || 'row' };
  }
  return best;
}

/** "Week 1: …", "Module 2 …" headings, with everything up to the next one belonging to it. */
function fromKeywords(ctx: Ctx): { units: ParsedUnit[]; events: ParsedEvent[]; kw: string } | null {
  const { lines, resolver } = ctx;
  interface Hit { idx: number; kw: string; n: number; end?: number; rest: string }
  const hits: Hit[] = [];
  lines.forEach((l, idx) => {
    if (l.cells || (isBullet(l) && !l.heading) || l.text.length > 150) return;
    const m = UNIT_LINE.exec(l.text);
    if (!m) return;
    const kw = m[1].toLowerCase() === 'wk' ? 'week' : m[1].toLowerCase();
    const raw = m[2].toLowerCase();
    const n = /^\d/.test(raw) ? Number(raw) : ROMAN[raw];
    if (!n) return;
    const rest = (m[4] || '').trim();
    if (/^(of|from|in|and|pp?\.|pages?)\b/i.test(rest)) return; // "Chapter 3 of the textbook" is a reference, not a heading
    hits.push({ idx, kw, n, end: m[3] ? Number(m[3]) : undefined, rest });
  });
  let pick: string | null = null;
  const stats = KEYWORDS.map(kw => {
    const h = hits.filter(x => x.kw === kw);
    const distinct = new Set(h.map(x => x.n)).size;
    let up = 0; for (let k = 1; k < h.length; k++) if (h[k].n > h[k - 1].n) up++;
    return { kw, h, distinct, ok: h.length >= 2 && distinct >= Math.max(2, h.length * 0.8) && up >= (h.length - 1) * 0.7 };
  });
  // Prefer the coarsest label that appears at least 3 times (modules before weeks), else any that appears twice
  pick = stats.find(s => s.ok && s.h.length >= 3)?.kw ?? stats.find(s => s.ok)?.kw ?? null;
  if (!pick) return null;
  const chosen = hits.filter(h => h.kw === pick);
  const starts = new Set(chosen.map(h => h.idx));

  const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
  chosen.forEach((h, k) => {
    let end = k + 1 < chosen.length ? chosen[k + 1].idx : lines.length;
    // don't let the last unit swallow grading policy, etc.
    for (let q = h.idx + 1; q < end; q++) {
      const l = lines[q];
      if (starts.has(q)) { end = q; break; }
      if ((l.heading && l.heading <= 2 && ADMIN.test(l.text)) || (!l.cells && !isBullet(l) && l.text.length < 50 && ADMIN.test(l.text) && /^[A-Z0-9 &/:,\-]+$/.test(l.text) && words(l.text) <= 5)) { end = q; break; }
    }
    let body = lines.slice(h.idx + 1, end);
    let rest = h.rest.replace(/^[\s:–—\-.|)]+/, '');
    let due: string | undefined;
    const dh = findDate(rest);
    if (dh) {
      const d = resolver.resolve(dh.end ?? dh.start);
      if (d) due = !dh.end && pick === 'week' ? addDays(d, 6) : d;
      rest = stripDate(rest);
    }
    if (!rest && body.length && !isBullet(body[0]) && !body[0].cells && body[0].text.length <= 100 && !TASK_START.test(body[0].text) && !READ_START.test(body[0].text)) {
      let t = body[0].text;
      const dh2 = findDate(t);
      if (dh2 && !due) { const d = resolver.resolve(dh2.end ?? dh2.start); if (d) due = !dh2.end && pick === 'week' ? addDays(d, 6) : d; }
      if (dh2) t = stripDate(t);
      if (t) { rest = t; body = body.slice(1); }
    }
    const label = pick[0].toUpperCase() + pick.slice(1);
    const num = h.end && h.end > h.n ? `${label}s ${h.n}–${h.end}` : `${label} ${h.n}`;
    const u = emptyUnit(cap(rest ? `${num}: ${clean(rest)}` : num, 90));
    u.due = due;
    fillUnit(u, body, events, resolver);
    units.push(u);
  });
  return units.length >= 2 ? { units, events, kw: pick } : null;
}

/** Schedules written as dated lines: "Sep 22 – Vectors". */
function fromDates(ctx: Ctx): { units: ParsedUnit[]; events: ParsedEvent[] } | null {
  const { lines, resolver } = ctx;
  const idxs: number[] = [];
  lines.forEach((l, i) => {
    if (l.cells || l.text.length > 160) return;
    const h = findDate(l.text);
    if (h && h.index <= 2 && !TASK_START.test(l.text.replace(/^[\s\W]*/, '').slice(h.length)) && !TASK_WORD.test(l.text)) idxs.push(i);
  });
  if (idxs.length < 3) return null;
  const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
  idxs.forEach((i, k) => {
    const end = k + 1 < idxs.length ? idxs[k + 1] : Math.min(lines.length, i + 12);
    const h = findDate(lines[i].text)!;
    const d = resolver.resolve(h.end ?? h.start);
    const title = clean(stripDate(lines[i].text)) || `Session ${k + 1}`;
    const u = emptyUnit(cap(title, 90));
    if (d) u.due = d;
    fillUnit(u, lines.slice(i + 1, end), events, resolver);
    units.push(u);
  });
  return { units, events };
}

/** Headings in the file (Word heading styles / larger PDF text), minus admin sections. */
function fromHeadings(ctx: Ctx): { units: ParsedUnit[]; events: ParsedEvent[] } | null {
  const { lines, resolver } = ctx;
  let from = 0; let to = lines.length;
  const mark = lines.findIndex(l => !l.cells && SCHEDULE_MARK.test(l.text.replace(/^\d+[.)]\s*/, '')) && (l.heading || l.text.length < 40));
  const sectionLevel = mark >= 0 ? lines[mark].heading : undefined;
  if (mark >= 0) {
    from = mark + 1;
    for (let q = from; q < lines.length; q++) {
      const l = lines[q];
      if (l.heading && (sectionLevel ? l.heading <= sectionLevel : l.heading === 1) && ADMIN.test(l.text)) { to = q; break; }
    }
  }
  const slice = lines.slice(from, to);
  const level = [1, 2, 3].find(lv => slice.filter(l => l.heading === lv && !ADMIN.test(l.text) && !l.cells).length >= 3) as 1 | 2 | 3 | undefined;
  if (!level) return null;
  const idxs = slice.map((l, i) => (l.heading === level && !ADMIN.test(l.text) && !l.cells ? i : -1)).filter(i => i >= 0);
  const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
  idxs.forEach((i, k) => {
    const end = k + 1 < idxs.length ? idxs[k + 1] : slice.length;
    let title = slice[i].text; let due: string | undefined;
    const h = findDate(title);
    if (h) { const d = resolver.resolve(h.end ?? h.start); if (d) due = d; title = stripDate(title) || title; }
    const u = emptyUnit(cap(clean(title.replace(/^\d+[.)]\s*/, '')), 90));
    u.due = due;
    fillUnit(u, slice.slice(i + 1, end).filter(l => !(l.heading && l.heading < level)), events, resolver);
    units.push(u);
  });
  return units.length >= 3 ? { units, events } : null;
}

/** "1. Intro  2. Vectors  3. …" */
function fromNumbered(ctx: Ctx): { units: ParsedUnit[]; events: ParsedEvent[] } | null {
  const { lines, resolver } = ctx;
  const re = /^(\d{1,2})[.)]\s+(\S.*)$/;
  const idxs: number[] = [];
  let last = 0;
  lines.forEach((l, i) => {
    if (l.cells || l.text.length > 140) return;
    const m = re.exec(l.text);
    if (m && Number(m[1]) === last + 1 && !ADMIN.test(m[2])) { idxs.push(i); last = Number(m[1]); }
  });
  if (idxs.length < 3) return null;
  const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
  idxs.forEach((i, k) => {
    const end = k + 1 < idxs.length ? idxs[k + 1] : Math.min(lines.length, i + 10);
    const u = emptyUnit(cap(clean(re.exec(lines[i].text)![2]), 90));
    fillUnit(u, lines.slice(i + 1, end).filter(l => !re.test(l.text)), events, resolver);
    units.push(u);
  });
  return { units, events };
}

/** Last resort: take the topic-like lines and cut them into even modules. */
function chunk(ctx: Ctx, count: number): ParsedUnit[] {
  const { lines } = ctx;
  const mark = lines.findIndex(l => !l.cells && SCHEDULE_MARK.test(l.text));
  const pool = (mark >= 0 ? lines.slice(mark + 1) : lines).filter(l => !l.cells || l.cells.length < 2);
  let items = pool.filter(l => isBullet(l) && !ADMIN.test(l.text) && l.text.length < 200).map(l => cap(clean(l.text), 200));
  if (items.length < count) items = pool.filter(l => !ADMIN.test(l.text) && !l.heading && l.text.length > 6 && l.text.length < 160).map(l => cap(clean(l.text), 200));
  items = items.filter(t => t.length > 3);
  const n = Math.max(1, Math.min(count, items.length || 1));
  const per = Math.ceil(items.length / n);
  return Array.from({ length: n }, (_, k) => {
    const u = emptyUnit(`Module ${k + 1}`);
    u.topics = items.slice(k * per, (k + 1) * per);
    if (u.topics.length <= 2) u.title = cap(`Module ${k + 1}: ${u.topics[0]}`, 90);
    return u;
  }).filter(u => u.topics.length);
}

// ───────────────────────── entry point ─────────────────────────

export interface Options { forceChunks?: number }

export function parseSyllabus(raw: Line[], opts: Options = {}): Parsed {
  const lines = normalise(raw);
  const notes: string[] = [];
  const joined = lines.map(l => l.text).join('\n');
  const years = (joined.match(/\b20[1-4]\d\b/g) || []).map(Number);
  const counts = new Map<number, number>();
  years.forEach(y => counts.set(y, (counts.get(y) || 0) + 1));
  const docYear = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const resolver = new DateResolver(docYear);
  const ctx: Ctx = { lines, resolver, notes };

  // Title: first real line, skipping the word "Syllabus"
  let courseTitle: string | undefined;
  for (const l of lines.slice(0, 8)) {
    const t = clean(l.text);
    if (!t || /^(course\s+)?syllabus$/i.test(t) || t.length > 110 || findDate(t)) continue;
    courseTitle = t.replace(/\s*[-–—:]\s*syllabus$/i, '').replace(/^syllabus\s*(?:for|[-–—:])\s*/i, ''); break;
  }
  // Short overview, when the file has one
  let description: string | undefined;
  const di = lines.findIndex(l => !l.cells && /^(course )?(description|overview|about (?:this|the) course|aims?)\s*:?$/i.test(l.text));
  if (di >= 0) {
    const body: string[] = [];
    for (const l of lines.slice(di + 1, di + 8)) { if (l.heading || l.cells || isBullet(l)) break; body.push(l.text); if (body.join(' ').length > 280) break; }
    if (body.length) description = cap(body.join(' '), 420);
  }

  let units: ParsedUnit[] = []; let events: ParsedEvent[] = [];
  let method = ''; let confidence: Parsed['confidence'] = 'low';

  const useTable = fromTable(ctx);
  const useKw = fromKeywords(ctx);
  if (opts.forceChunks) {
    units = chunk(ctx, opts.forceChunks);
    method = `Split the topic lines evenly into ${units.length} modules, as you asked.`;
    confidence = 'medium';
  } else if (useTable && (!useKw || useTable.units.length >= useKw.units.length)) {
    units = useTable.units; events = useTable.events; confidence = 'high';
    method = `Found a schedule table and made one module for each of its ${units.length} rows.`;
  } else if (useKw) {
    units = useKw.units; events = useKw.events; confidence = 'high';
    method = `Found ${units.length} headings labelled “${useKw.kw[0].toUpperCase() + useKw.kw.slice(1)} …” and made one module for each, with everything under a heading kept with it.`;
  } else {
    const d = fromDates(ctx);
    if (d) { units = d.units; events = d.events; confidence = 'medium'; method = `Found ${units.length} dated entries in the schedule and made one module for each.`; }
    else {
      const h = fromHeadings(ctx);
      if (h) { units = h.units; events = h.events; confidence = 'medium'; method = `Used the ${units.length} section headings in the schedule as modules.`; }
      else {
        const n = fromNumbered(ctx);
        if (n) { units = n.units; events = n.events; confidence = 'medium'; method = `Used the ${units.length} numbered items as modules.`; }
      }
    }
  }
  if (!units.length) {
    const weeks = /\b(\d{1,2})[- ]weeks?\b/i.exec(joined);
    const guess = weeks ? Math.min(12, Math.max(2, Number(weeks[1]))) : 6;
    units = chunk(ctx, guess);
    method = units.length
      ? `I couldn’t find a clear week-by-week or module structure, so I cut the topic lines into ${units.length} even modules${weeks ? ` (the file mentions ${weeks[1]} weeks)` : ''}. Please check the groupings.`
      : 'I couldn’t find any module structure or topic lines to use.';
    confidence = 'low';
  }

  // Assessments listed outside the schedule (e.g. a grading table with dates)
  for (const l of lines) {
    for (const text of l.cells ?? [l.text]) if (TASK_WORD.test(text) && findDate(text) && !UNIT_LINE.test(text)) addEvent(events, text, resolver);
  }
  events.sort((a, b) => a.date.localeCompare(b.date));

  if (resolver.assumed && (units.some(u => u.due) || events.length)) notes.push('The file doesn’t give a year, so dates use the current year. Check them.');
  if (resolver.ambiguous) notes.push('Dates like 05/03 were read day-first (5 March).');
  if (units.length > 30) { units = units.slice(0, 30); notes.push('Only the first 30 modules were kept.'); }

  return { courseTitle, description, units, events, method, confidence, notes };
}
