/**
 * What the demo's tabs show: three made-up documents, and a small list of tasks kept behind
 * calls that take a moment, as a server would. Nothing here is the library's: it stands in for
 * a program's own data.
 */

export interface DemoDocument {
  readonly id: string;
  readonly name: string;
  readonly lines: readonly string[];
}

export interface Heading {
  readonly line: number;
  readonly text: string;
}

const SECTIONS = [
  'Receiving', 'Inspection', 'Storage', 'Picking', 'Packing', 'Dispatch', 'Returns', 'Stocktake',
  'Labelling', 'Quarantine', 'Maintenance', 'Reporting',
];

function makeDocument(id: string, name: string, sections: number, linesPerSection: number): DemoDocument {
  const lines: string[] = [];
  for (let section = 0; section < sections; section += 1) {
    lines.push(`# ${section + 1}. ${SECTIONS[section % SECTIONS.length]}`);
    for (let line = 1; line <= linesPerSection; line += 1) {
      lines.push(`${name}, section ${section + 1}, step ${line}: check, record, hand over.`);
    }
  }
  return { id, name, lines };
}

export const DOCUMENTS: readonly DemoDocument[] = [
  makeDocument('handbook', 'Warehouse handbook', 12, 24),
  makeDocument('audit', 'Audit checklist', 8, 14),
  makeDocument('safety', 'Safety notes', 5, 30),
];

export function findDocument(id: string | null): DemoDocument | null {
  return DOCUMENTS.find((document) => document.id === id) ?? null;
}

export function headingsOf(document: DemoDocument): readonly Heading[] {
  const headings: Heading[] = [];
  document.lines.forEach((text, line) => {
    if (text.startsWith('# ')) headings.push({ line, text: text.slice(2) });
  });
  return headings;
}

/* ── Tasks, behind calls that take a moment ──────────────────────────────────────────────────── */

export interface Task {
  readonly id: string;
  readonly title: string;
  readonly done: boolean;
}

let tasks: readonly Task[] = [
  { id: 't1', title: 'Count aisle 4', done: false },
  { id: 't2', title: 'Re-label returns shelf', done: true },
  { id: 't3', title: 'Order pallet wrap', done: false },
];

/** How many times the task list has been read: shown by the demo, counted by its checks. */
export const taskReads = { list: 0, one: 0 };

const LATENCY_MS = 60;
const later = <T>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS));

export function fetchTasks(): Promise<readonly Task[]> {
  taskReads.list += 1;
  return later(tasks);
}

export function fetchTask(id: string): Promise<Task | null> {
  taskReads.one += 1;
  return later(tasks.find((task) => task.id === id) ?? null);
}

export function saveTask(changed: Task): Promise<Task> {
  tasks = tasks.map((task) => (task.id === changed.id ? changed : task));
  return later(changed);
}
