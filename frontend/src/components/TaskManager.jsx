import { useId, useRef, useState } from 'react';
import { createTask, deleteTask, updateTask } from '../api/tasks';

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});

function formatDueDate(dueDate, todayIso) {
  if (!dueDate) {
    return null;
  }
  if (dueDate === todayIso) {
    return 'Today';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!match) {
    return dueDate;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return dateFormatter.format(new Date(year, month - 1, day));
}

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function TaskManager({
  tasks,
  setTasks,
  loading,
  loadError,
  onRetryLoad,
}) {
  const headingId = useId();
  const formHeadingId = useId();
  const titleId = useId();
  const titleErrorId = useId();
  const titleInputRef = useRef(null);

  const [actionError, setActionError] = useState('');
  const [liveStatus, setLiveStatus] = useState('');

  const [title, setTitle] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyIds, setBusyIds] = useState(() => new Set());

  const titleMissing = title.trim().length === 0;
  const showTitleError = submitAttempted && titleMissing;

  const setTaskBusy = (id, busy) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  const handleCreateTask = async (event) => {
    event.preventDefault();
    setSubmitAttempted(true);
    setActionError('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      titleInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createTask({
        title: trimmedTitle,
        description: '',
        due_date: null,
        priority: 'medium',
      });
      setTasks((prev) => [created, ...prev]);
      setTitle('');
      setSubmitAttempted(false);
      setLiveStatus(`Added task "${created.title}".`);
    } catch (error) {
      setActionError(error.message || 'Failed to add task.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (task) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    setActionError('');
    setTaskBusy(task.id, true);

    try {
      const updated = await updateTask(task.id, { status: nextStatus });
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? updated : item)),
      );
      setLiveStatus(`Marked "${updated.title}" as ${updated.status}.`);
    } catch (error) {
      setActionError(error.message || 'Failed to update task status.');
    } finally {
      setTaskBusy(task.id, false);
    }
  };

  const handleDeleteTask = async (task) => {
    setActionError('');
    setTaskBusy(task.id, true);

    try {
      await deleteTask(task.id);
      setTasks((prev) => prev.filter((item) => item.id !== task.id));
      setLiveStatus(`Deleted task "${task.title}".`);
    } catch (error) {
      setActionError(error.message || 'Failed to delete task.');
      setTaskBusy(task.id, false);
    }
  };

  const pendingCount = tasks.filter((t) => t.status !== 'completed').length;
  const todayIso = getTodayIsoDate();

  return (
    <section className="panel task-manager" aria-labelledby={headingId}>
      <div className="visually-hidden" aria-live="polite">
        {liveStatus}
      </div>

      <div className="panel-header">
        <div className="panel-heading-group">
          <span className="panel-icon-box" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              className="panel-heading-icon"
            >
              <rect
                x="4"
                y="4"
                width="16"
                height="16"
                rx="4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M8.5 12L10.75 14.25L15.5 9.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>

          <div className="panel-title-stack">
            <h2 id={headingId} className="panel-title">
              Tasks
            </h2>
            <p className="panel-subtitle">Keep track of what needs doing.</p>
          </div>
        </div>

        <span className="open-count-badge" aria-label={`${pendingCount} open tasks`}>
          {pendingCount} OPEN
        </span>
      </div>

      {actionError && (
        <div role="alert" className="alert-banner">
          {actionError}
        </div>
      )}

      <div className="task-scroll-region">
        {loading && (
          <div className="list-state">
            <progress aria-label="Loading tasks" className="loading-spinner" />
            <span>Loading tasks…</span>
          </div>
        )}

        {!loading && loadError && (
          <div role="alert" className="alert-banner alert-banner--with-action">
            <span>{loadError}</span>
            <button type="button" className="retry-btn" onClick={onRetryLoad}>
              Retry
            </button>
          </div>
        )}

        {!loading && !loadError && tasks.length === 0 && (
          <div className="empty-state">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              className="empty-state__icon"
              aria-hidden="true"
            >
              <rect
                x="4"
                y="4"
                width="16"
                height="16"
                rx="3.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M8.5 12L10.75 14.25L15.5 9.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <p className="empty-state__title">No tasks yet</p>
            <p className="empty-state__desc">
              Add a task below or ask LifePilot to organize your day.
            </p>
          </div>
        )}

        {!loading && !loadError && tasks.length > 0 && (
          <ul className="task-list">
            {tasks.map((task) => {
              const isCompleted = task.status === 'completed';
              const isBusy = busyIds.has(task.id);
              const checkboxId = `task-toggle-${task.id}`;
              const formattedDate = formatDueDate(task.due_date, todayIso);
              const isOverdue =
                !isCompleted &&
                Boolean(task.due_date && task.due_date < todayIso);
              const metaLabel = isCompleted
                ? 'Done'
                : formattedDate
                  ? isOverdue
                    ? `Overdue · ${formattedDate}`
                    : formattedDate
                  : null;

              return (
                <li key={task.id} className="task-list-item">
                  <article
                    className={`task-row ${isCompleted ? 'is-completed' : ''}`}
                  >
                    <div className="task-row__main">
                      <label htmlFor={checkboxId} className="task-check-label">
                        <input
                          id={checkboxId}
                          type="checkbox"
                          className="task-checkbox"
                          checked={isCompleted}
                          disabled={isBusy}
                          onChange={() => handleToggleStatus(task)}
                        />
                        <span className="task-title">{task.title}</span>
                      </label>

                      {task.description && (
                        <p className="task-description">{task.description}</p>
                      )}
                    </div>

                    <div className="task-row__meta">
                      {metaLabel && (
                        <span
                          className={`task-due-label ${isOverdue ? 'task-due-label--overdue' : ''}`}
                        >
                          {metaLabel}
                        </span>
                      )}

                      <button
                        type="button"
                        className="delete-btn"
                        aria-label={`Delete task: ${task.title}`}
                        disabled={isBusy}
                        onClick={() => handleDeleteTask(task)}
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          className="ui-icon"
                          aria-hidden="true"
                        >
                          <path
                            d="M4 7H20M9 7V5C9 4.45 9.45 4 10 4H14C14.55 4 15 4.45 15 5V7M6 7L7 19C7.05 19.55 7.5 20 8.05 20H15.95C16.5 20 16.95 19.55 17 19L18 7"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form
        className="task-quick-form"
        aria-labelledby={formHeadingId}
        onSubmit={handleCreateTask}
        noValidate
      >
        <h3 id={formHeadingId} className="visually-hidden">
          Add a new task
        </h3>

        <div
          className={`task-quick-bar ${showTitleError ? 'is-invalid' : ''}`}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            className="task-quick-icon"
            aria-hidden="true"
          >
            <path
              d="M12 5V19M5 12H19"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          <label htmlFor={titleId} className="visually-hidden">
            Add a task
          </label>
          <input
            ref={titleInputRef}
            id={titleId}
            name="title"
            type="text"
            className="task-quick-input"
            placeholder="Add a task"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (submitAttempted && e.target.value.trim()) {
                setSubmitAttempted(false);
              }
            }}
            required
            aria-invalid={showTitleError ? 'true' : 'false'}
            aria-describedby={showTitleError ? titleErrorId : undefined}
            enterKeyHint="done"
          />

          {title.trim().length > 0 && (
            <button
              type="submit"
              className="task-quick-submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Adding…' : 'Add'}
            </button>
          )}
        </div>

        {showTitleError && (
          <p id={titleErrorId} className="error-msg">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="9"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M12 8V12.5M12 16H12.01"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Enter a task title before adding.</span>
          </p>
        )}
      </form>
    </section>
  );
}

export default TaskManager;
