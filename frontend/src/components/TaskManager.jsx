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
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            className="panel-heading-icon"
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
          <h2 id={headingId} className="panel-title">
            Task Manager
          </h2>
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

        <div className="task-form__primary">
          <div className="field field--grow">
            <label htmlFor={titleId} className="visually-hidden">
              Task title
            </label>
            <input
              ref={titleInputRef}
              id={titleId}
              name="title"
              type="text"
              className={`text-input ${showTitleError ? 'user-invalid-fallback' : ''}`}
              placeholder="New task title…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setTitleTouched(true)}
              required
              aria-invalid={showTitleError ? 'true' : 'false'}
              aria-describedby={showTitleError ? titleErrorId : undefined}
              enterKeyHint="done"
            />
          </div>

          <button
            type="submit"
            className="primary-btn task-add-btn"
            disabled={isSubmitting}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 5V19M5 12H19"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{isSubmitting ? 'Adding…' : 'Add'}</span>
          </button>
        </div>

        {showTitleError && (
          <p id={titleErrorId} className="error-msg">
            <svg
              width="16"
              height="16"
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

        <div className="task-form__meta">
          <fieldset className="priority-fieldset">
            <legend className="visually-hidden">Priority</legend>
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

          <div className="field field--date">
            <label htmlFor={dueDateId} className="visually-hidden">
              Due date
            </label>
            <input
              id={dueDateId}
              name="due_date"
              type="date"
              className="text-input text-input--compact"
              aria-label="Due date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="field field--grow">
            <label htmlFor={descriptionId} className="visually-hidden">
              Notes
            </label>
            <input
              id={descriptionId}
              name="description"
              type="text"
              className="text-input text-input--compact"
              placeholder="Notes (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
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
            <p className="empty-state__title">
              {tasks.length === 0
                ? 'No active tasks'
                : `No ${filter} tasks`}
            </p>
            <p className="empty-state__desc">
              {tasks.length === 0
                ? 'Create a task above or ask LifePilot to build your plan.'
                : 'Switch filters or add a new task above.'}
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
                        {formattedDate && (
                          <span
                            className={`due-tag ${isOverdue ? 'due-tag--overdue' : ''}`}
                          >
                            {isOverdue ? 'Overdue · ' : ''}
                            {formattedDate}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="task-card__actions">
                      <button
                        type="button"
                        className="delete-btn"
                        aria-label={`Delete task: ${task.title}`}
                        disabled={isBusy}
                        onClick={() => handleDeleteTask(task)}
                      >
                        <svg
                          width="16"
                          height="16"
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
    </section>
  );
}

export default TaskManager;
