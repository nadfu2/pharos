import type { State, Project, Unit } from './store';
import { PALETTE, uid, ymd } from './store';

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return ymd(d); };
/** Days from today until the next given weekday (0 = Sunday … 6 = Saturday); 0 if today. */
const until = (weekday: number) => (weekday - new Date().getDay() + 7) % 7;

const CALC = `# Projectile calculator (Module 3 mini project)
import math

g = 9.81  # m/s^2

def projectile(v, angle_deg):
    a = math.radians(angle_deg)
    rng = v**2 * math.sin(2 * a) / g
    height = (v * math.sin(a))**2 / (2 * g)
    return rng, height

v = float(input("Launch speed (m/s): ") or 20)
for angle in (30, 45, 60):
    r, h = projectile(v, angle)
    print(f"{angle:>2} deg  range {r:6.2f} m   max height {h:5.2f} m")
`;

const unit = (title: string, status: Unit['status'], due?: string): Unit => ({ id: uid(), title, status, due, blocks: [] });

export function seed(): State {
  const py: Project = {
    id: uid(), name: 'Python for Engineers', kind: 'learning', category: 'Learning', color: PALETTE.slate,
    description: 'Learning Python for engineering calculations, one module a week.',
    finished: false, created: Date.now(), collaborators: ['Maya', 'Tom'],
    units: [
      unit('Variables & types', 'done'),
      unit('Control flow', 'done'),
      unit('Functions & scope', 'doing', day(until(0) || 7)),
      unit('Data with NumPy', 'todo'),
      unit('Plotting results', 'todo'),
      unit('Final build', 'todo'),
    ],
    events: [
      { id: uid(), date: day(until(4) || 7), time: '19:00', title: 'Weekly call', color: PALETTE.slate },
    ],
    files: [], reflections: [
      { id: uid(), date: day(-6), title: 'Module 2 wrap-up', text: 'Loops finally clicked once I traced them by hand.', mood: 'Good' },
    ],
    messages: [
      { id: uid(), author: 'Maya', text: 'Did anyone get the range formula to match the textbook?', at: Date.now() - 3600e3 * 5 },
    ],
    minis: [
      {
        id: uid(), kind: 'code', title: 'Projectile calculator', status: 'doing',
        notes: 'Range and max height for 30/45/60 degrees.', code: CALC,
        checklist: [
          { id: uid(), text: 'Range formula', done: true },
          { id: uid(), text: 'Max height', done: true },
          { id: uid(), text: 'Plot the trajectory', done: false },
        ],
      },
      {
        id: uid(), kind: 'build', title: 'Desk wind turbine', status: 'todo', notes: 'Physical build: 3D-printed blades, small DC motor as generator.',
        checklist: [{ id: uid(), text: 'Order motor', done: false }, { id: uid(), text: 'Print blades', done: false }],
      },
    ],
    snippets: [{ id: uid(), name: 'projectile.py', lang: 'python', code: CALC }],
    docs: [{
      id: uid(), title: 'Module 3 notes', updated: Date.now(),
      html: '<h1>Module 3: Functions &amp; scope</h1><p>A function packages a calculation so it can be reused. Variables made inside a function are <strong>local</strong> to it.</p><h2>Worked example</h2><p>The projectile calculator splits the maths into one function:</p>',
    }],
  };
  py.units[2].blocks = [
    {
      id: uid(), type: 'plan', plan: {
        concepts: ['Defining functions', 'Arguments & return values', 'Local vs global scope'],
        examples: ['Projectile calculator', 'Unit converter'],
        outcome: 'Write a reusable function that solves an engineering formula.',
      },
    },
    {
      id: uid(), type: 'table', title: 'Lessons', table: {
        columns: ['Lesson', 'Topic', 'Status', 'Link'],
        rows: [
          ['3.1', 'def and return', 'Done', ''],
          ['3.2', 'Arguments', 'Done', ''],
          ['3.3', 'Default values', 'In progress', ''],
          ['3.4', 'Scope', 'To do', ''],
        ],
      },
    },
    { id: uid(), type: 'links', links: [{ id: uid(), label: 'Python docs: functions', url: 'https://docs.python.org/3/tutorial/controlflow.html#defining-functions' }] },
  ];

  const web: Project = {
    id: uid(), name: 'Portfolio website', kind: 'creative', category: 'Creative', color: PALETTE.rust,
    description: 'A personal site to show engineering projects.', finished: false, created: Date.now(), collaborators: ['Priya'],
    units: [unit('Research & moodboard', 'done'), unit('Wireframes', 'done'), unit('Build pages', 'doing'), unit('Content', 'todo'), unit('Launch', 'todo')],
    events: [], files: [], messages: [], reflections: [], minis: [], snippets: [], docs: [],
  };
  const jp: Project = {
    id: uid(), name: 'Japanese N5', kind: 'learning', category: 'Learning', color: PALETTE.ochre,
    description: '', finished: false, created: Date.now(), collaborators: [],
    units: Array.from({ length: 9 }, (_, i) => unit(`Chapter ${i + 1}`, i < 2 ? 'done' : 'todo')),
    events: [], files: [], messages: [], reflections: [], minis: [], snippets: [], docs: [],
  };
  const done: Project = {
    id: uid(), name: 'CAD basics', kind: 'learning', category: 'Learning', color: PALETTE.sage,
    description: '', finished: true, created: Date.now(), collaborators: [],
    units: [unit('Sketches', 'done'), unit('Extrudes', 'done')],
    events: [], files: [], messages: [], reflections: [], minis: [], snippets: [], docs: [],
  };

  return {
    version: 1,
    profile: { name: 'Nadya', tagline: 'Engineer, learning to code.', city: 'Manchester' },
    projects: [py, web, jp, done],
    todos: [
      { id: uid(), text: 'Lesson 3.4 Scope', done: false, date: day(0), projectId: py.id },
      { id: uid(), text: 'Module 2 reflection', done: false, date: day(0), projectId: py.id },
    ],
    goals: [
      { id: uid(), text: 'Finish Python course', done: false },
      { id: uid(), text: 'Ship portfolio', done: false },
      { id: uid(), text: 'Pass N5', done: false },
    ],
    friends: [
      { id: uid(), name: 'Maya', color: PALETTE.slate, note: 'Python course' },
      { id: uid(), name: 'Tom', color: PALETTE.rust, note: 'Python course' },
      { id: uid(), name: 'Priya', color: PALETTE.ochre, note: 'Portfolio' },
    ],
    activity: [
      { id: uid(), text: 'Maya asked a question in Python for Engineers', at: Date.now() - 3600e3 * 5, projectId: py.id },
      { id: uid(), text: 'Module 2 marked done', at: Date.now() - 86400e3 * 2, projectId: py.id },
    ],
    seenActivity: 0,
  };
}
