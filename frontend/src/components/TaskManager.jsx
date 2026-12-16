import { useId, useRef, useState } from 'react';
import { createTask, deleteTask, updateTask } from '../api/tasks';

const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
];

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

function formatDueDate(dueDate) {
  if (!dueDate) {
    return null;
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
  const dueDateId = useId();
  const descriptionId = useId();
  const titleInputRef = useRef(null);

  const [actionError, setActionError] = useState('');
  const [liveStatus, setLiveStatus] = useState('');
  const [filter, setFilter] = useState('all');

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState('medium');
  const [description, setDescription] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyIds, setBusyIds] = useState(() => new Set());

  const titleMissing = title.trim().length === 0;
  const showTitleError = (titleTouched || submitAttempted) && titleMissing;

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
        description: description.trim(),
        due_date: dueDate || null,
        priority,
      });
      setTasks((prev) => [created, ...prev]);
      setTitle('');
      setDueDate('');
      setPriority('medium');
      setDescription('');
      setTitleTouched(false);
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

  const pendingCount = tasks.filter((t) => t.status === 'pending').length;
  const completedCount = tasks.length - pendingCount;
  const filterCounts = {
    all: tasks.length,
    pending: pendingCount,
    completed: completedCount,
  };
  const filteredTasks = tasks.filter((t) => {
    if (filter === 'all') {
      return true;
    }
    return t.status === filter;
  });

  const todayIso = getTodayIsoDate();

  return (
    <section className="panel task-manager" aria-labelledby={headingId}>
      <div className="visually-hidden" aria-live="polite">
        {liveStatus}
      </div>

      <div className="panel-header">
        <div className="panel-heading-group">
          <span className="panel-icon panel-icon--cyan" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <rect
                x="4"
                y="4"
                width="16"
                height="16"
                rx="4"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <path
                d="M8.5 12.2L10.8 14.5L15.8 9.5"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            <h2 id={headingId} className="panel-title">
              Task Manager
            </h2>
            <p className="panel-subtitle">
              {pendingCount} pending · {completedCount} completed
            </p>
          </div>
        </div>

        <div className="filter-group" role="group" aria-label="Filter tasks">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`filter-btn ${filter === item.value ? 'is-active' : ''}`}
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
            >
              <span>{item.label}</span>
              <span className="filter-count">{filterCounts[item.value]}</span>
            </button>
          ))}
        </div>
      </div>

      <form
        className="task-form"
        aria-labelledby={formHeadingId}
        onSubmit={handleCreateTask}
        noValidate
      >
        <h3 id={formHeadingId} className="visually-hidden">
          Add a new task
        </h3>

        <div className="form-row">
          <div className="field field--grow">
            <label htmlFor={titleId} className="field-label">
              Task title <span aria-hidden="true">*</span>
            </label>
            <input
              ref={titleInputRef}
              id={titleId}
              name="title"
              type="text"
              className={`text-input ${showTitleError ? 'user-invalid-fallback' : ''}`}
              placeholder="e.g., Polish hackathon demo script"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setTitleTouched(true)}
              required
              aria-invalid={showTitleError ? 'true' : 'false'}
              aria-describedby={showTitleError ? titleErrorId : undefined}
              enterKeyHint="done"
            />
            {showTitleError && (
              <p id={titleErrorId} className="error-msg">
                <span role="img" aria-label="Error">
                  !
                </span>{' '}
                Enter a task title before adding.
              </p>
            )}
          </div>

          <div className="field field--date">
            <label htmlFor={dueDateId} className="field-label">
              Due date
            </label>
            <input
              id={dueDateId}
              name="due_date"
              type="date"
              className="text-input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>

        <div className="form-row form-row--secondary">
          <fieldset className="priority-fieldset">
            <legend className="field-label">Priority</legend>
            <div className="priority-options">
              {PRIORITIES.map((option) => (
                <label
                  key={option.value}
                  className={`priority-pill priority-pill--${option.value}`}
                >
                  <input
                    type="radio"
                    name="priority"
                    value={option.value}
                    checked={priority === option.value}
                    onChange={(e) => setPriority(e.target.value)}
                  />
                  <span className="priority-dot" aria-hidden="true" />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="field field--grow">
            <label htmlFor={descriptionId} className="field-label">
              Notes
            </label>
            <input
              id={descriptionId}
              name="description"
              type="text"
              className="text-input"
              placeholder="Optional context or estimate"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className="primary-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Adding…' : '+ Add Task'}
            </button>
          </div>
        </div>
      </form>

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

        {!loading && !loadError && filteredTasks.length === 0 && (
          <div className="empty-state empty-state--illustrated">
            <div className="empty-illustration" aria-hidden="true">
              <svg viewBox="0 0 80 80" fill="none">
                <circle
                  cx="40"
                  cy="40"
                  r="30"
                  stroke="url(#emptyGrad)"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <rect
                  x="24"
                  y="25"
                  width="32"
                  height="30"
                  rx="7"
                  fill="rgba(99, 102, 241, 0.12)"
                  stroke="rgba(129, 140, 248, 0.45)"
                  strokeWidth="1.5"
                />
                <path
                  d="M32 38L37.5 43.5L48.5 32.5"
                  stroke="#22d3ee"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <defs>
                  <linearGradient
                    id="emptyGrad"
                    x1="10"
                    y1="10"
                    x2="70"
                    y2="70"
                  >
                    <stop stopColor="#6366f1" />
                    <stop offset="1" stopColor="#06b6d4" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <p className="empty-state__title">
              {tasks.length === 0
                ? 'Your focus queue is clear'
                : `No ${filter} tasks`}
            </p>
            <p className="empty-state__desc">
              {tasks.length === 0
                ? 'Add a task above or ask LifePilot in AI Chat to plan your schedule.'
                : 'Switch filters above or add a new task to get moving.'}
            </p>
          </div>
        )}

        {!loading && !loadError && filteredTasks.length > 0 && (
          <ul className="task-list">
            {filteredTasks.map((task) => {
              const isCompleted = task.status === 'completed';
              const isBusy = busyIds.has(task.id);
              const checkboxId = `task-toggle-${task.id}`;
              const formattedDate = formatDueDate(task.due_date);
              const isOverdue =
                !isCompleted &&
                Boolean(task.due_date && task.due_date < todayIso);

              return (
                <li key={task.id}>
                  <article
                    className={`task-card ${isCompleted ? 'is-completed' : ''}`}
                  >
                    <div className="task-card__main">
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

                      <div className="task-meta">
                        <span
                          className={`priority-tag priority-tag--${task.priority}`}
                        >
                          {task.priority}
                        </span>
                        <span
                          className={`state-tag ${isCompleted ? 'state-tag--done' : 'state-tag--pending'}`}
                        >
                          {isCompleted ? 'Completed' : 'Pending'}
                        </span>
                        {formattedDate && (
                          <span
                            className={`due-tag ${isOverdue ? 'due-tag--overdue' : ''}`}
                          >
                            {isOverdue ? 'Overdue · ' : 'Due '}
                            {formattedDate}
                          </span>
                        )}
                      </div>
                    </div>

                    <footer className="task-card__actions">
                      <button
                        type="button"
                        className="delete-btn"
                        aria-label={`Delete task: ${task.title}`}
                        disabled={isBusy}
                        onClick={() => handleDeleteTask(task)}
                      >
                        <svg
                          viewBox="0 0 20 20"
                          fill="none"
                          className="delete-btn__icon"
                          aria-hidden="true"
                        >
                          <path
                            d="M4.5 6H15.5M8 6V4.5C8 4.22 8.22 4 8.5 4H11.5C11.78 4 12 4.22 12 4.5V6M6.5 6L7.2 15.1C7.24 15.61 7.66 16 8.17 16H11.83C12.34 16 12.76 15.61 12.8 15.1L13.5 6"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>Delete</span>
                      </button>
                    </footer>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export default TaskManager;
