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
  /** Table row, or text that sits in separate columns on the page. */
  cells?: string[];
  /** PDF only: left edge of each chunk of text on the line, and the line's height and page. */
  xs?: number[];
  y?: number;
  page?: number;
}

export interface ParsedTable { title: string; columns: string[]; rows: string[][] }
export interface ParsedUnit {
  title: string;
  /** Concepts / topics covered */
  topics: string[];
  /** Project or practice ideas */
  examples: string[];
  /** Courses, readings and other resources */
  readings: string[];
  tasks: string[];
  outcome: string;
  /** YYYY-MM-DD */
  start?: string;
  due?: string;
}
export interface ParsedEvent { title: string; date: string }
export interface Parsed {
  courseTitle?: string;
  description?: string;
  units: ParsedUnit[];
  events: ParsedEvent[];
  /** Tables in the file that weren't used to build the modules. */
  tables: ParsedTable[];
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
  let m: RegExpExecArray | null;

  const iso = /\b(20\d\d)-(\d{2})-(\d{2})\b/g;
  while ((m = iso.exec(text))) if (validMD(+m[2], +m[3])) cands.push({ start: { y: +m[1], m: +m[2], d: +m[3] }, index: m.index, length: m[0].length });

  // "Sep 22", "September 22nd, 2026", also "Sep 22–26"
  const md = new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})${ORD}(?:,?\\s+(20\\d\\d))?(?![\\d:])`, 'gi');
  while ((m = md.exec(text))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    if (!validMD(mo, +m[2])) continue;
    const start: RawDate = { y: yr(m[3]), m: mo, d: +m[2] };
    let end: RawDate | undefined; let length = m[0].length;
    const t = /^\s*(?:–|—|-|to)\s*(\d{1,2})(?![\d:/.])/.exec(text.slice(m.index + length));
    if (t && validMD(mo, +t[1])) { end = { ...start, d: +t[1] }; length += t[0].length; }
    cands.push({ start, end, index: m.index, length });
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

/** Every date in a piece of text, in order. */
export function findDates(text: string): DateHit[] {
  const out: DateHit[] = [];
  let off = 0;
  for (let guard = 0; guard < 20; guard++) {
    const h = findDate(text.slice(off));
    if (!h) break;
    out.push({ ...h, index: h.index + off });
    off += h.index + Math.max(1, h.length);
  }
  return out;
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
    const d = new Date(y, r.m - 1, r.d);
    if (d.getMonth() !== r.m - 1) return ''; // e.g. 31 Feb
    this.year = y;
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

const ADMIN = /\b(grad(?:e|ing)s?|marking|assessment (?:policy|criteria|weighting|breakdown)|polic(?:y|ies)|academic (?:integrity|honesty|misconduct)|plagiari[sz]m|attendance|office hours?|contact|instructors?|lecturers?|teaching (?:staff|team|assistants?)|teaching assistants?|prerequisites?|co-?requisites?|text ?books?|required (?:text|materials?|reading)|reading list|accessib\w+|disabilit\w+|late (?:work|submissions?|penalt\w+)|extensions?|mitigating|conduct|communication|course (?:description|overview|aims?|information|details|check)|about (?:the|this) course|overview|aims?|learning (?:outcomes?|objectives?)|objectives?|outcomes?|introduction|welcome|schedule of|how to|support|wellbeing|well-being|technology|equipment|software|references|bibliography|feedback|evaluation|appendix|disclaimer|copyright|safety|ethics|using ai|prompts to reuse|first (?:four|few|two|three|five) weeks)\b/i;
const SCHEDULE_MARK = /^(?:(?:weekly |course |class |lecture |teaching |module |unit )?(?:schedule|outline|calendar|timetable|programme|program|plan|syllabus|content|contents|topics)(?: of (?:topics|study))?|schedule of topics|what we(?:'|’)ll cover|week by week|week-by-week)\s*:?$/i;

const TASK_START = /^(?:(?:due|deadline)\b|(?:assignment|assignments|homework|hw|quiz|quizzes|lab|lab report|project|essay|report|problem set|pset|worksheet|test|exam|presentation|coursework)\s*(?:#?\d+\b|:)|(?:mid-?term|final)\b|submit\b|submission\b|deliverables?\b)/i;
const TASK_WORD = /\b(assignments?|homework|quiz(?:zes)?|exams?|mid-?terms?|final|tests?|labs?|projects?|essays?|reports?|submi(?:t|ssion)|deliverables?|problem sets?|coursework|presentations?|deadline|due)\b/i;
const READ_START = /^(?:(?:required |recommended |suggested |further )?(?:readings?|texts?|resources?|slides|video|watch|listen)\s*:|chapters?\s+\d|ch\.?\s*\d|pp?\.\s*\d|pages?\s+\d|textbook\b)/i;

// Order matters: when a file uses several of these, the earlier one is the course structure (chapters are usually just textbook references)
const KEYWORDS = ['module', 'unit', 'week', 'session', 'lecture', 'part', 'topic', 'stage', 'phase', 'block', 'chapter', 'lesson', 'class'];
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const UNIT_LINE = new RegExp(`^(${KEYWORDS.join('|')}|wk)s?\\.?\\s*#?\\s*(\\d{1,2}[a-z]?|[ivx]{1,4})(?:\\s*(?:–|—|-|to|&|and)\\s*(\\d{1,2}))?\\b(?![/:]\\d)\\s*(.*)$`, 'i');

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s•·▪◦●○■□✓*\-–—>]+/, '').trim();
const cap = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const isBullet = (l: Line) => !!l.bullet || /^[•·▪◦●○■□\-–—*]\s+/.test(l.text);
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "06a" → "6a", "DSA 01" → "dsa1", "Week 3" → "3": so a schedule row can find its section. */
function normId(s: string): string {
  const t = s.trim().toLowerCase().replace(/\.$/, '');
  const m = /^(?:(?:module|unit|week|wk|session|lecture|part|topic|stage|phase|block|chapter|lesson|class)\s*)?(?:([a-z]{2,6})\s*)?(\d{1,2})([a-z]?)$/.exec(t);
  if (m) return `${m[1] ?? ''}${Number(m[2])}${m[3]}`;
  const r = /^(?:(?:module|unit|week|part|stage|phase)\s*)?([ivx]{1,4})$/.exec(t);
  return r && ROMAN[r[1]] ? String(ROMAN[r[1]]) : t;
}

const emptyUnit = (title: string): ParsedUnit => ({ title, topics: [], examples: [], readings: [], tasks: [], outcome: '' });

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
  const unbalanced = (s: string) => (s.match(/\(/g) || []).length > (s.match(/\)/g) || []).length;
  for (const l of lines) {
    const prev = out[out.length - 1];
    if (prev && !l.cells && !prev.cells && !l.heading && !prev.heading && !l.bullet && !UNIT_LINE.test(l.text)
      && l.page === prev.page
      && ((/^[a-z(]/.test(l.text) && !/[:.;!?]$/.test(prev.text)) || ((/[,(]$/.test(prev.text) || unbalanced(prev.text)) && prev.text.length > 50))) {
      prev.text += ' ' + l.text;
    } else out.push(l);
  }
  return out;
}

// ───────────────────────── section contents ─────────────────────────

type Kind = 'topics' | 'examples' | 'readings' | 'tasks' | 'outcome';
const LABELS: [RegExp, Kind][] = [
  [/^(?:learning |key )?(?:outcomes?|objectives?|goals?|aims?)$/i, 'outcome'],
  [/^(?:core |key |main )?(?:concepts?|topics?|content|contents|covered|agenda|themes?|skills?|we will cover|this (?:week|module|unit))$/i, 'topics'],
  [/^(?:courses?|readings?|required reading|recommended reading|resources?|materials?|where to learn(?: it)?|references?|preparation|pre-?class|textbooks?|required|recommended)$/i, 'readings'],
  [/^(?:milestone )?(?:projects?|project ideas|project examples|practice|exercises?|activities|hands-on)$/i, 'examples'],
  [/^(?:assignments?|homework|deliverables?|deadlines?|assessments?|due|tasks?)$/i, 'tasks'],
];
/** "Concepts: a, b" → { kind: 'topics', rest: 'a, b' };  "Milestone projects (build 3):" → { kind: 'examples', rest: '' } */
function labelOf(t: string): { kind: Kind; rest: string } | null {
  const m = /^([^:]{2,60}?)\s*(?:\([^)]*\))?\s*:\s*(.*)$/.exec(t);
  if (m) {
    const label = m[1].replace(/\s*\([^)]*\)\s*$/, '').trim();
    for (const [re, kind] of LABELS) if (re.test(label)) return { kind, rest: m[2].trim() };
    return null;
  }
  return null;
}

/** Split at a separator that is not inside brackets. */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = []; let depth = 0; let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}
/** "a, b, c" or "a; b" into items, without breaking up brackets. */
function splitItems(s: string, kind: Kind): string[] {
  let parts = splitTop(s, ';');
  if (kind === 'readings') parts = parts.flatMap(x => x.split(/(?<=[.)])\s+(?=[A-Z])/));
  if (kind === 'topics' && parts.length === 1) { const c = splitTop(s, ','); if (c.length >= 3) parts = c; }
  return parts.map(x => clean(x).replace(/\.$/, '').replace(/^and\s+/i, '')).filter(Boolean);
}

/** Sort a block of lines into topics, projects, readings and tasks. */
function fillUnit(u: ParsedUnit, body: Line[], events: ParsedEvent[], resolver: DateResolver) {
  let mode: Kind = 'topics';
  const outcome: string[] = [];
  const put = (kind: Kind, text: string) => {
    const t = clean(text);
    if (!t) return;
    if (kind === 'outcome') outcome.push(t);
    else if (kind === 'tasks') { u.tasks.push(cap(t, 300)); addEvent(events, t, resolver); }
    else u[kind].push(cap(t, 300));
  };
  for (const l of body) {
    if (l.cells && l.cells.length > 1) { put('topics', l.cells.filter(Boolean).join(' – ')); continue; }
    const t = clean(l.text);
    if (!t) continue;
    const lab = labelOf(t);
    if (lab) {
      mode = lab.kind;
      if (lab.rest) for (const it of splitItems(lab.rest, lab.kind)) put(lab.kind, it);
      continue;
    }
    // a bare label on its own line: "Readings", "Assignments:"
    const bare = LABELS.find(([re]) => re.test(t.replace(/:$/, '')) && (/:$/.test(t) || l.heading || words(t) === 1));
    if (bare) { mode = bare[1]; continue; }
    let kind: Kind = mode;
    if (mode === 'topics') {
      if (READ_START.test(t)) kind = 'readings';
      else if (TASK_START.test(t) || /\bdue\b/i.test(t)) kind = 'tasks';
    }
    put(kind, t);
  }
  if (outcome.length) u.outcome = cap(outcome.join(' '), 400);
}

function addEvent(events: ParsedEvent[], text: string, resolver: DateResolver) {
  if (text.length > 110 || !TASK_WORD.test(text)) return; // long paragraphs that mention a project and a date are not deadlines
  const h = findDate(text);
  if (!h) return;
  const date = resolver.resolve(h.end ?? h.start);
  if (!date) return;
  const title = cap(stripDate(text).replace(/^(?:due|deadline)\s*[:\-–—]?\s*/i, '').trim() || text, 70);
  if (!events.some(e => e.date === date && e.title === title)) events.push({ title, date });
}

// ───────────────────────── tables ─────────────────────────

interface RawTable { start: number; end: number; head: string[]; rows: string[][]; intro: string; title: string }

const idLike = (s: string) => /^(?:[A-Za-z]{1,5}\s)?\d{1,2}[a-z]?[.)]?$/.test(s.trim());
const joinCell = (parts: string[]) => parts.join(' ').replace(/(\w)- (?=[a-z])/g, '$1-').replace(/\s+/g, ' ').trim();

/** Header rows are short labels, with no sentences or long numbers. */
function isHeadish(l: Line): boolean {
  return !!l.cells && l.cells.length >= 2 && !l.heading && l.cells.every(c => c.length > 0 && c.length < 34 && !/[.!?]$/.test(c) && !/\d{2,}/.test(c)) && !UNIT_LINE.test(l.text);
}

function extractTables(lines: Line[], skip: Set<number>): RawTable[] {
  const out: RawTable[] = [];
  const n = lines.length;
  const introOf = (i: number) => {
    const prev = lines.slice(Math.max(0, i - 8), i).filter(l => !l.cells);
    const head = [...prev].reverse().find(l => l.heading || (l.text.length < 60 && !/[.:]$/.test(l.text) && words(l.text) <= 7));
    return { intro: prev.map(l => l.text).join(' '), title: head ? clean(head.text) : '' };
  };
  for (let i = 0; i < n; i++) {
    const h = lines[i];
    if (skip.has(i) || !isHeadish(h)) continue;

    if (h.xs && h.page !== undefined) {
      // ── PDF table: columns are found from where the header words sit on the page ──
      const hx = h.xs; const head = h.cells!.slice();
      const colOf = (x: number) => { let c = 0; for (let q = 0; q < hx.length; q++) if (x + 4 >= hx[q]) c = q; return c; };
      let j = i + 1;
      const headCont: string[] = [];
      while (j < n && !skip.has(j) && lines[j].xs && !lines[j].cells && !lines[j].heading && lines[j].xs![0] + 4 >= hx[1] && lines[j].text.length < 30 && lines[j].page === h.page) {
        const c = colOf(lines[j].xs![0]); head[c] = `${head[c]} ${lines[j].text}`; headCont.push(lines[j].text); j++;
      }
      const bodyIdx: number[] = [];
      for (; j < n; j++) {
        const b = lines[j];
        if (skip.has(j) || !b.xs || b.heading) break;
        if (b.xs[0] < hx[0] - 3) break; // left of the table: ordinary text again
        if (!b.cells && colOf(b.xs[0]) === 0 && (b.text.length > 40 || /[.]$/.test(b.text))) break;
        bodyIdx.push(j);
      }
      if (bodyIdx.length < 2) continue;
      const sameHead = (b: Line) => !!b.cells && b.cells.length === h.cells!.length && b.cells.filter((c, k) => c.toLowerCase() === h.cells![k].toLowerCase()).length >= Math.max(2, h.cells!.length - 1);

      // drop repeated header rows (tables that continue on the next page), and the second line of such a header
      const data: number[] = [];
      let afterHead = false;
      for (const k of bodyIdx) {
        const b = lines[k];
        if (sameHead(b)) { afterHead = true; continue; }
        if (afterHead && !b.cells && headCont.includes(b.text)) { afterHead = false; continue; }
        afterHead = false;
        data.push(k);
      }
      const withCol0 = data.filter(k => lines[k].xs!.some(x => colOf(x) === 0));
      const idMode = withCol0.length >= 2 && withCol0.filter(k => idLike(lines[k].cells ? lines[k].cells![0] : lines[k].text)).length / withCol0.length >= 0.6;
      // typical line spacing inside a cell, to tell a new row from a wrapped line
      const gaps: number[] = [];
      for (let q = 1; q < data.length; q++) { const a = lines[data[q - 1]], b = lines[data[q]]; if (a.page === b.page && a.y !== undefined && b.y !== undefined) gaps.push(a.y - b.y); }
      gaps.sort((a, b) => a - b);
      const med = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;

      const rows: string[][][] = [];
      let prev: Line | undefined;
      for (const k of data) {
        const b = lines[k];
        const chunks = (b.cells ?? [b.text]).map((t, q) => ({ col: colOf(b.xs![q]), t }));
        const first = chunks.find(c => c.col === 0);
        let fresh: boolean;
        if (idMode) fresh = !!first && idLike(first.t);
        else if (!prev) fresh = true;
        else if (b.page !== prev.page) fresh = true;
        else if (med > 0 && b.y !== undefined && prev.y !== undefined) fresh = !!first && prev.y - b.y > med * 1.3;
        else fresh = chunks.length >= Math.ceil(head.length * 0.8);
        if (fresh || !rows.length) rows.push(head.map(() => []));
        for (const c of chunks) rows[rows.length - 1][c.col].push(c.t);
        prev = b;
      }
      const flat = rows.map(r => r.map(joinCell)).filter(r => r.some(Boolean));
      if (flat.length < 2) continue;
      const { intro, title } = introOf(i);
      out.push({ start: i, end: bodyIdx[bodyIdx.length - 1], head: head.map(x => joinCell([x])), rows: flat, intro, title });
      i = bodyIdx[bodyIdx.length - 1];
    } else {
      // ── Word / text table: every row already has its cells ──
      let j = i + 1;
      while (j < n && !skip.has(j) && lines[j].cells && !lines[j].heading) j++;
      if (j - i < 3) continue;
      const rows = lines.slice(i + 1, j).map(l => h.cells!.map((_, k) => l.cells![k] ?? '')).filter(r => r.some(Boolean));
      const { intro, title } = introOf(i);
      out.push({ start: i, end: j - 1, head: h.cells!.slice(), rows, intro, title });
      i = j - 1;
    }
  }
  return out;
}

const COL_NUM = /^(week|wk|module|unit|session|lecture|class|lesson|no\.?|#)/i;
const COL_DATE = /^(date|dates|when)/i;
const COL_TOPIC = /^(topic|topics|content|contents|theme|subject|title|description|lecture|session|class|lesson|chapter|name)/i;
const COL_CORE = /^(core idea|concepts?|key ideas?|summary|covers|what)/i;
const COL_READ = /^(reading|readings|resources?|materials?|preparation|text|where to learn|learn|courses?|source)/i;
const COL_EX = /^(practice|project|projects|exercises?|activities|activity|milestone|lab)/i;
const COL_TASK = /^(assignment|assignments|due|assessment|deliverable|homework|task)/i;

/** A schedule laid out as a table: Week | Date | Topic | Reading | Due */
function scheduleFromTable(t: RawTable, resolver: DateResolver): { units: ParsedUnit[]; events: ParsedEvent[]; label: string } | null {
  const head = t.head.map(h => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex(h => re.test(h));
  const numCol = col(COL_NUM);
  const dateCol = col(COL_DATE);
  let topicCol = col(COL_TOPIC);
  if (topicCol === numCol) topicCol = head.findIndex((h, k) => k !== numCol && /^(topic|topics|content|contents|theme|subject|title|description|name)/.test(h));
  const readCol = col(COL_READ), taskCol = col(COL_TASK);
  if (topicCol < 0 && numCol >= 0) topicCol = head.findIndex((_, k) => k !== numCol && k !== dateCol && k !== readCol && k !== taskCol);
  if (topicCol < 0 || (numCol < 0 && dateCol < 0)) return null;

  const word = numCol >= 0 ? (/^(\w+)/.exec(head[numCol])?.[1] ?? 'Week') : '';
  const label = word && word !== 'no' ? cap1(word) : '';
  const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
  t.rows.forEach((r, k) => {
    const topic = clean(r[topicCol] || '');
    const numRaw = numCol >= 0 ? clean(r[numCol] || '') : '';
    const n = /^\D*(\d{1,2})/.exec(numRaw)?.[1];
    if (!topic && !numRaw) return;
    const title = topic ? (n && numCol !== topicCol && !/^(week|module|unit|session|lecture|class|lesson)\b/i.test(topic) ? `${label ? label + ' ' : ''}${n}: ${topic}` : topic) : numRaw || `${label} ${k + 1}`;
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
  return units.length >= 2 ? { units, events, label: label || 'row' } : null;
}

// ───────────────────────── dated rows ─────────────────────────

interface DatedUnit extends ParsedUnit { id?: string }
interface Ctx { lines: Line[]; resolver: DateResolver; notes: string[] }

/** Schedule lines that end in dates: "01  Language basics  6  9 Dec 2026  19 Jan 2027". */
function fromDateRows(ctx: Ctx, used: Set<number>): { units: DatedUnit[]; prefixes: Set<string> } | null {
  const { lines, resolver } = ctx;
  interface Row { idx: number; id?: string; idText?: string; title: string; start?: RawDate; end: RawDate }
  const parse = (l: Line, idx: number): Row | null => {
    const t = l.text.trim();
    if (l.heading || t.length > 220 || isBullet(l) || (l.cells && !l.xs)) return null;
    const ds = findDates(t);
    if (!ds.length) return null;
    const last = ds[ds.length - 1];
    if (t.slice(last.index + last.length).replace(/[\s.)]+/g, '')) return null; // the dates must close the line
    let startHit: DateHit | undefined;
    if (ds.length >= 2) {
      const a = ds[ds.length - 2];
      if (/^[\s\-–—,]*(?:to|until)?[\s\-–—]*$/i.test(t.slice(a.index + a.length, last.index))) startHit = a;
    }
    let head = t.slice(0, (startHit ?? last).index).trim().replace(/[\s:–—\-,|]+$/, '');
    const wk = /^(.*\S)\s+\d{1,2}\s*(?:weeks?|wks?)?$/i.exec(head); // a "weeks" column just before the dates
    if (wk && words(wk[1]) >= 2) head = wk[1];
    const m = /^((?:[A-Za-z]{2,6}\s+)?\d{1,2}[a-z]?)[\s:.)–—-]+(\S.*)$/.exec(head);
    return { idx, id: m ? normId(m[1]) : undefined, idText: m ? m[1] : undefined, title: clean(m ? m[2] : head), start: startHit ? startHit.start : last.end ? last.start : undefined, end: last.end ?? last.start };
  };
  const parsed = lines.map((l, i) => parse(l, i));
  // runs of consecutive rows (a repeated header line or other short label-only line in between is fine)
  const groups: Row[][] = []; let cur: Row[] = []; let gap = 0;
  lines.forEach((l, i) => {
    const r = parsed[i];
    if (r) { cur.push(r); gap = 0; return; }
    const noise = !/\d/.test(l.text) && words(l.text) <= 6 && !/[.!?]$/.test(l.text);
    if (cur.length && noise && gap < 2) { gap++; return; }
    if (cur.length) groups.push(cur);
    cur = []; gap = 0;
  });
  if (cur.length) groups.push(cur);
  const good = groups
    .filter(g => g.length >= 3 && g.filter(r => r.id).length / g.length >= 0.6 && g.filter(r => TASK_WORD.test(r.title)).length / g.length < 0.4)
    .sort((a, b) => b.length - a.length)[0];
  if (!good) return null;

  // a header line just above ("Module  Weeks  Start  End") tells us what to call the numbered rows
  let label = '';
  for (let q = good[0].idx - 1; q >= Math.max(0, good[0].idx - 3); q--) {
    const w = /^([A-Za-z]+)\b/.exec(lines[q].text)?.[1]?.toLowerCase();
    if (w && KEYWORDS.includes(w) && !/\d/.test(lines[q].text)) { label = cap1(w); break; }
  }
  const prefixes = new Set<string>();
  const units: DatedUnit[] = good.map(r => {
    const pre = r.id ? /^[a-z]+/.exec(r.id)?.[0] : undefined;
    if (pre) prefixes.add(pre);
    const shown = r.idText ?? '';
    const title = r.title ? (shown ? `${/^\d/.test(shown) && label ? label + ' ' : ''}${shown}: ${r.title}` : r.title) : shown;
    const u: DatedUnit = { ...emptyUnit(cap(title, 90)), id: r.id };
    const due = resolver.resolve(r.end);
    if (due) u.due = due;
    if (r.start) { const s = resolver.resolve(r.start); if (s) u.start = s; }
    return u;
  });
  for (let q = Math.max(0, good[0].idx - 3); q <= good[good.length - 1].idx; q++) used.add(q);
  return { units, prefixes };
}

// ───────────────────────── numbered headings ─────────────────────────

interface Hit { idx: number; kw: string; id: string; idText: string; ord: number; end?: number; rest: string }

function keywordHits(lines: Line[]): Hit[] {
  const hits: Hit[] = [];
  lines.forEach((l, idx) => {
    if ((l.cells && !l.xs) || (isBullet(l) && !l.heading) || l.text.length > 150) return;
    if (l.cells && l.cells.length > 2) return;
    const m = UNIT_LINE.exec(l.text);
    if (!m) return;
    const kw = m[1].toLowerCase() === 'wk' ? 'week' : m[1].toLowerCase();
    const raw = m[2].toLowerCase();
    const num = /^\d/.test(raw) ? Number(/^\d+/.exec(raw)![0]) : ROMAN[raw];
    if (!num) return;
    const rest = (m[4] || '').trim();
    if (/^(of|from|in|and|pp?\.|pages?)\b/i.test(rest)) return; // "Chapter 3 of the textbook" is a reference, not a heading
    const suffix = /^\d+([a-z])$/.exec(raw)?.[1] ?? '';
    hits.push({ idx, kw, id: normId(m[2]), idText: m[2], ord: num * 30 + (suffix ? suffix.charCodeAt(0) - 96 : 0), end: m[3] ? Number(m[3]) : undefined, rest });
  });
  return hits;
}

/** Which label ("Module", "Week" …) the file uses for its structure, and which headings carry it. */
function pickKeyword(hits: Hit[]): { kw: string; chosen: Hit[] } | null {
  const stats = KEYWORDS.map(kw => {
    const h = hits.filter(x => x.kw === kw);
    const distinct = new Set(h.map(x => x.id)).size;
    let up = 0; for (let k = 1; k < h.length; k++) if (h[k].ord > h[k - 1].ord) up++;
    return { kw, h, ok: h.length >= 2 && distinct >= Math.max(2, h.length * 0.8) && up >= (h.length - 1) * 0.7 };
  });
  // Prefer the coarsest label that appears at least 3 times (modules before weeks), else any that appears twice
  const best = stats.find(s => s.ok && s.h.length >= 3) ?? stats.find(s => s.ok);
  return best ? { kw: best.kw, chosen: best.h } : null;
}

/** Where a section that starts at `hit` stops. */
function sectionEnd(lines: Line[], hit: Hit, nextStart: number): number {
  const own = lines[hit.idx].heading;
  let end = nextStart;
  for (let q = hit.idx + 1; q < end; q++) {
    const l = lines[q];
    if (l.heading && l.heading <= Math.min(2, own ?? 2)) { end = q; break; }
    if ((l.heading && l.heading <= 2 && ADMIN.test(l.text)) || (!l.cells && !isBullet(l) && l.text.length < 50 && ADMIN.test(l.text) && /^[A-Z0-9 &/:,\-]+$/.test(l.text) && words(l.text) <= 5)) { end = q; break; }
  }
  return end;
}

/** "Week 1: …", "Module 2 …" headings, with everything up to the next one belonging to it. */
function fromKeywords(ctx: Ctx, pick: { kw: string; chosen: Hit[] }): { units: ParsedUnit[]; events: ParsedEvent[] } | null {
  const { lines, resolver } = ctx;
  const { kw, chosen } = pick;
  const starts = new Set(chosen.map(h => h.idx));
  const label = cap1(kw);
  const units: ParsedUnit[] = []; const events: ParsedEvent[] = [];
  chosen.forEach((h, k) => {
    let end = sectionEnd(lines, h, k + 1 < chosen.length ? chosen[k + 1].idx : lines.length);
    for (let q = h.idx + 1; q < end; q++) if (starts.has(q)) { end = q; break; }
    let body = lines.slice(h.idx + 1, end);
    let rest = h.rest.replace(/^[\s:–—\-.|)]+/, '');
    let due: string | undefined;
    const dh = findDate(rest);
    if (dh) {
      const d = resolver.resolve(dh.end ?? dh.start);
      if (d) due = !dh.end && kw === 'week' ? addDays(d, 6) : d;
      rest = stripDate(rest);
    }
    if (!rest && body.length && !isBullet(body[0]) && !body[0].cells && body[0].text.length <= 100 && !TASK_START.test(body[0].text) && !READ_START.test(body[0].text) && !labelOf(body[0].text)) {
      let t = body[0].text;
      const dh2 = findDate(t);
      if (dh2 && !due) { const d = resolver.resolve(dh2.end ?? dh2.start); if (d) due = !dh2.end && kw === 'week' ? addDays(d, 6) : d; }
      if (dh2) t = stripDate(t);
      if (t) { rest = t; body = body.slice(1); }
    }
    const num = h.end && h.end > h.ord / 30 ? `${label}s ${h.idText}–${h.end}` : `${label} ${h.idText}`;
    const u = emptyUnit(cap(rest ? `${num}: ${clean(rest)}` : num, 90));
    u.due = due;
    fillUnit(u, body, events, resolver);
    units.push(u);
  });
  return units.length >= 2 ? { units, events } : null;
}

/** Fill schedule rows with the details from matching "Module 06a …" sections. */
function attachSections(ctx: Ctx, units: DatedUnit[], hits: Hit[], events: ParsedEvent[]): number {
  const { lines, resolver } = ctx;
  const ids = new Set(units.map(u => u.id).filter(Boolean) as string[]);
  const best = KEYWORDS.map(kw => ({ kw, n: new Set(hits.filter(h => h.kw === kw && ids.has(h.id)).map(h => h.id)).size })).sort((a, b) => b.n - a.n)[0];
  if (!best || best.n < 2) return 0;
  const mine = hits.filter(h => h.kw === best.kw && ids.has(h.id));
  const startsAll = new Set(hits.map(h => h.idx));
  const seen = new Set<string>();
  let filled = 0;
  for (const h of mine) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    const u = units.find(x => x.id === h.id);
    if (!u) continue;
    let end = sectionEnd(lines, h, lines.length);
    for (let q = h.idx + 1; q < end; q++) if (startsAll.has(q)) { end = q; break; }
    fillUnit(u, lines.slice(h.idx + 1, end), events, resolver);
    filled++;
  }
  return filled;
}

/** Fill schedule rows from a detail table: "# | Topic | Core idea | Where to learn | Practice". */
function attachTable(t: RawTable, units: DatedUnit[], prefixes: Set<string>): number {
  const head = t.head.map(h => h.toLowerCase().trim());
  const idCol = head.findIndex(h => COL_NUM.test(h));
  if (idCol < 0 || t.rows.filter(r => idLike(r[idCol] || '')).length < 2) return 0;
  const intro = (t.intro + ' ' + t.title).toLowerCase();
  const pre = [...prefixes].find(p => new RegExp(`\\b${p}\\b`).test(intro)) ?? '';
  const other = (re: RegExp) => head.findIndex((h, k) => k !== idCol && re.test(h));
  const nameCol = other(/^(topic|name|title)$/), coreCol = other(COL_CORE), readCol = other(COL_READ), exCol = other(COL_EX), outCol = other(/^(outcome|objective|goal)/);
  let hit = 0;
  for (const r of t.rows) {
    const idc = (r[idCol] || '').trim();
    if (!idLike(idc)) continue;
    const u = units.find(x => x.id === normId(`${pre} ${idc}`.trim()));
    if (!u) continue;
    hit++;
    const items = (s: string, kind: Kind) => splitItems(s, kind).map(x => cap(x, 300));
    if (coreCol >= 0 && r[coreCol]) u.topics.push(...items(r[coreCol], 'topics'));
    else if (nameCol >= 0 && r[nameCol] && !u.title.toLowerCase().includes(r[nameCol].toLowerCase().slice(0, 12))) u.topics.push(clean(r[nameCol]));
    if (readCol >= 0 && r[readCol]) u.readings.push(...items(r[readCol], 'readings'));
    if (exCol >= 0 && r[exCol]) u.examples.push(...items(r[exCol], 'examples'));
    if (outCol >= 0 && r[outCol]) u.outcome = cap(clean(r[outCol]), 400);
  }
  return hit >= 2 ? hit : 0;
}

// ───────────────────────── other layouts ─────────────────────────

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
  const used = new Set<number>();          // lines already turned into modules
  const tableUsed = new Set<RawTable>();   // tables whose content went into modules

  const hits = keywordHits(lines);
  const kwPick = pickKeyword(hits);
  const kwCount = kwPick?.chosen.length ?? 0;
  const rows = opts.forceChunks ? null : fromDateRows(ctx, used);
  const tables = extractTables(lines, used);
  const dry = new DateResolver(docYear);
  const cand = tables.map(t => ({ t, n: scheduleFromTable(t, dry)?.units.length ?? 0 })).filter(x => x.n).sort((a, b) => b.n - a.n)[0];

  if (opts.forceChunks) {
    units = chunk(ctx, opts.forceChunks);
    method = `Split the topic lines evenly into ${units.length} modules, as you asked.`;
    confidence = 'medium';
  } else if (rows && rows.units.length >= kwCount && (!cand || rows.units.length >= cand.n)) {
    // The schedule gives each module's dates; details come from matching sections and tables
    units = rows.units;
    const sections = attachSections(ctx, rows.units, hits, events);
    let fromTables = 0;
    for (const t of tables) { const k = attachTable(t, rows.units, rows.prefixes); if (k) { fromTables += k; tableUsed.add(t); } }
    const withDates = units.filter(u => u.due).length;
    confidence = 'high';
    method = `Found a schedule of ${units.length} modules with dates (${withDates} dated) and used it as the structure.`
      + (sections ? ` Filled in concepts, courses and projects for ${sections} of them from their sections.` : '')
      + (fromTables ? ` Filled in ${fromTables} more from a table.` : '');
  } else if (cand && (kwCount === 0 || cand.n >= kwCount)) {
    const r = scheduleFromTable(cand.t, resolver)!;
    units = r.units; events = r.events; confidence = 'high'; tableUsed.add(cand.t);
    method = `Found a schedule table and made one module for each of its ${units.length} rows.`;
  } else if (kwPick) {
    const k = fromKeywords(ctx, kwPick);
    if (k) {
      units = k.units; events = k.events; confidence = 'high';
      method = `Found ${units.length} headings labelled “${cap1(kwPick.kw)} …” and made one module for each, with everything under a heading kept with it.`;
    }
  }
  if (!units.length && !opts.forceChunks) {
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
  lines.forEach((l, i) => {
    if (used.has(i)) return;
    for (const text of l.cells ?? [l.text]) if (TASK_WORD.test(text) && findDate(text) && !UNIT_LINE.test(text)) addEvent(events, text, resolver);
  });
  events.sort((a, b) => a.date.localeCompare(b.date));

  // Tables that weren't used to build modules can still be brought in as tables
  const otherTables: ParsedTable[] = tables.filter(t => !tableUsed.has(t) && t.rows.length >= 2).slice(0, 6).map((t, k) => ({
    title: cap(t.title || `Table ${k + 1}`, 60),
    columns: t.head.slice(0, 8).map(h => cap(h || ' ', 40)),
    rows: t.rows.slice(0, 80).map(r => t.head.slice(0, 8).map((_, c) => cap(r[c] ?? '', 400))),
  }));

  if (resolver.assumed && (units.some(u => u.due) || events.length)) notes.push('The file doesn’t give a year, so dates use the current year. Check them.');
  if (resolver.ambiguous) notes.push('Dates like 05/03 were read day-first (5 March).');
  if (units.length > 40) { units = units.slice(0, 40); notes.push('Only the first 40 modules were kept.'); }
  units = units.map(u => { const { id: _id, ...rest } = u as DatedUnit; return rest; });

  return { courseTitle, description, units, events, tables: otherTables, method, confidence, notes };
}

