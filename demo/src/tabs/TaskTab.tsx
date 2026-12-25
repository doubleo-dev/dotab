import { useEffect, useState } from 'react';

import { useAnnounce, useRefresh, useTab, useTopicVersion } from 'dotab';

import { fetchTask, saveTask, type Task } from '../data.ts';

/** What a Task tab keeps: the task it shows, and its title so the strip can name the tab at once. */
export interface TaskState {
  readonly kind: 'task';
  readonly taskId: string;
  readonly title: string;
}

export function isTaskState(value: unknown): value is TaskState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Partial<TaskState>;
  return state.kind === 'task' && typeof state.taskId === 'string' && typeof state.title === 'string';
}

/** What a link of the task list and a task shares: which task was pressed last. */
export interface SharedTask {
  readonly taskId: string;
}

export function isSharedTask(value: unknown): value is SharedTask {
  return typeof value === 'object' && value !== null && typeof (value as SharedTask).taskId === 'string';
}

/**
 * One task: the tab's own, or, while the tab is linked to the list, the one pressed there. Saving
 * announces two topics: the task's own, which any other tab open on the same task reads again on,
 * and the list's, which the Tasks tab reads again on. No tab knows of another.
 */
export default function TaskTab() {
  const tab = useTab<TaskState, SharedTask>();
  const announce = useAnnounce();
  const own = isTaskState(tab.tab.state) ? tab.tab.state.taskId : null;
  const taskId = tab.linkGroup ? tab.linkGroup.shared.taskId : own;
  const changed = useTopicVersion(taskId === null ? null : `task:${taskId}`);
  const { generation } = useRefresh();
  const [task, setTask] = useState<Task | null>(null);
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    if (taskId === null) return;
    let current = true;
    void fetchTask(taskId).then((read) => {
      if (current) setTask(read);
    });
    return () => {
      current = false;
    };
  }, [taskId, changed, generation]);

  // What was typed belongs to the task it was typed for.
  useEffect(() => setDraft(null), [taskId]);

  // The strip names the tab by the task's title, which the tab keeps in its state.
  const { setState } = tab;
  useEffect(() => {
    if (task !== null) setState({ kind: 'task', taskId: task.id, title: task.title });
  }, [task, setState]);

  async function save(next: Task) {
    await saveTask(next);
    setDraft(null);
    announce(`task:${next.id}`, 'tasks');
  }

  if (taskId === null) return <p className="demo-empty">This tab names no task.</p>;
  if (task === null) return <p className="demo-empty">Loading…</p>;

  return (
    <div className="dotab-page">
      <section className="dotab-panel">
        <h2 className="dotab-panel__title">
          {task.title}
          <span className={`dotab-badge ${task.done ? 'dotab-badge--ok' : 'dotab-badge--warn'}`} data-testid="task-state">
            {task.done ? 'done' : 'open'}
          </span>
        </h2>
        <div className="dotab-form-grid">
          <label className="dotab-field">
            <span className="dotab-field__label">Title</span>
            <input
              value={draft ?? task.title}
              onChange={(event) => setDraft(event.target.value)}
              data-testid="task-title"
            />
          </label>
          <button
            type="button"
            className="dotab-button dotab-button--primary"
            disabled={draft === null || draft.trim() === '' || draft === task.title}
            onClick={() => void save({ ...task, title: (draft ?? task.title).trim() })}
            data-testid="task-save"
          >
            Save
          </button>
          <button
            type="button"
            className="dotab-button"
            onClick={() => void save({ ...task, done: !task.done })}
            data-testid="task-toggle"
          >
            {task.done ? 'Reopen' : 'Mark done'}
          </button>
        </div>
      </section>
    </div>
  );
}
