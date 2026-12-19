import { useEffect, useState } from 'react';

import { useRefresh, useTab, useTopicVersion } from 'dotab';

import { fetchTasks, taskReads, type Task } from '../data.ts';

/**
 * The task list. It is linked to nothing: it merely shows the same tasks a Task tab edits, and
 * reads them again by itself whenever one is announced as changed (`useTopicVersion`), or when
 * the top bar's refresh is pressed (`useRefresh`).
 */
export default function TasksTab() {
  const tab = useTab();
  const changed = useTopicVersion('tasks');
  const { generation } = useRefresh();
  const [tasks, setTasks] = useState<readonly Task[] | null>(null);
  const [reads, setReads] = useState(0);

  useEffect(() => {
    let current = true;
    void fetchTasks().then((read) => {
      if (!current) return;
      setTasks(read);
      setReads(taskReads.list);
    });
    return () => {
      current = false;
    };
  }, [changed, generation]);

  return (
    <div className="dotab-page dotab-page--full-width">
      <section className="dotab-panel">
        <div className="dotab-panel__header-row">
          <h2 className="dotab-panel__title">Tasks</h2>
          <span className="dotab-badge" data-testid="tasks-reads">read {reads} times</span>
        </div>
        <p className="dotab-panel__hint">
          Open a task, change it there, and this list follows without being asked.
        </p>
        <table className="dotab-table" data-testid="tasks-table">
          <thead>
            <tr><th>Task</th><th>State</th><th className="dotab-table__actions" /></tr>
          </thead>
          <tbody>
            {tasks === null && (
              <tr><td className="dotab-table__empty" colSpan={3}>Loading…</td></tr>
            )}
            {tasks?.map((task) => (
              <tr key={task.id} data-task={task.id}>
                <td>{task.title}</td>
                <td>
                  <span className={`dotab-badge ${task.done ? 'dotab-badge--ok' : 'dotab-badge--warn'}`}>
                    {task.done ? 'done' : 'open'}
                  </span>
                </td>
                <td className="dotab-table__actions">
                  <div className="dotab-table__action-stack">
                    <button
                      type="button"
                      className="dotab-button dotab-button--small"
                      onClick={() => tab.openBeside({ typeId: 'task', state: { kind: 'task', taskId: task.id, title: task.title } })}
                    >
                      Open
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
