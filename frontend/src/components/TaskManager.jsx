import { useId, useRef, useState } from 'react';
import {
  createTask,
  deleteTask,
  updateTask,
} from '../api/tasks';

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
  const filteredTasks = tasks.filter((t) => {
    if (filter === 'all') {
      return true;
    }
    return t.status === filter;
  });

  const todayIso = getTodayIsoDate();

  return (
    <section className="task-manager" aria-labelledby={headingId}>
      <div className="visually-hidden" aria-live="polite">
        {liveStatus}
      </div>

      <div className="panel-header">
        <div>
          <h2 id={headingId} className="panel-title">
            Smart Task Manager
          </h2>
          <p className="panel-subtitle">
            {pendingCount} pending · {completedCount} completed
          </p>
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
              {item.label}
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
              placeholder="e.g., Finish hackathon demo"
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
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="field field--grow">
            <label htmlFor={descriptionId} className="field-label">
              Notes (optional)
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
              {isSubmitting ? 'Adding…' : 'Add Task'}
            </button>
          </div>
        </div>
      </form>

      {actionError && (
        <div role="alert" className="alert-banner">
          {actionError}
        </div>
      )}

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
          {tasks.length === 0
            ? 'No tasks yet. Add your first task above or ask LifePilot in AI Chat.'
            : `No ${filter} tasks.`}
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
              !isCompleted && Boolean(task.due_date && task.due_date < todayIso);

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
                        {task.priority} priority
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
                      Delete
                    </button>
                  </footer>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default TaskManager;
