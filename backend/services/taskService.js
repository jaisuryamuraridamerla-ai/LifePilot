const db = require('../db');

const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
const VALID_STATUSES = new Set(['pending', 'completed']);

class TaskValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TaskValidationError';
    this.statusCode = 400;
  }
}

class TaskNotFoundError extends Error {
  constructor(message = 'Task not found.') {
    super(message);
    this.name = 'TaskNotFoundError';
    this.statusCode = 404;
  }
}

function parseTaskId(rawId) {
  if (!/^\d+$/.test(String(rawId))) {
    return null;
  }
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validateTaskPayload(body, { partial = false } = {}) {
  const errors = [];
  const fields = {};

  if (!partial || Object.hasOwn(body, 'title')) {
    if (typeof body.title !== 'string' || body.title.trim().length === 0) {
      errors.push('title is required and must be a non-empty string.');
    } else {
      fields.title = body.title.trim();
    }
  }

  if (Object.hasOwn(body, 'description')) {
    if (body.description !== null && typeof body.description !== 'string') {
      errors.push('description must be a string.');
    } else {
      fields.description = (body.description ?? '').trim();
    }
  } else if (!partial) {
    fields.description = '';
  }

  if (Object.hasOwn(body, 'due_date')) {
    if (body.due_date === null || body.due_date === '') {
      fields.due_date = null;
    } else if (typeof body.due_date !== 'string') {
      errors.push('due_date must be a date string or null.');
    } else {
      fields.due_date = body.due_date.trim();
    }
  } else if (!partial) {
    fields.due_date = null;
  }

  if (Object.hasOwn(body, 'priority')) {
    if (!VALID_PRIORITIES.has(body.priority)) {
      errors.push('priority must be one of: low, medium, high.');
    } else {
      fields.priority = body.priority;
    }
  } else if (!partial) {
    fields.priority = 'medium';
  }

  if (Object.hasOwn(body, 'status')) {
    if (!VALID_STATUSES.has(body.status)) {
      errors.push('status must be one of: pending, completed.');
    } else {
      fields.status = body.status;
    }
  } else if (!partial) {
    fields.status = 'pending';
  }

  return { errors, fields };
}

const listTasksStmt = db.prepare(`
  SELECT id, title, description, due_date, priority, status, created_at
  FROM tasks
  ORDER BY created_at DESC, id DESC
`);

const getTaskByIdStmt = db.prepare(`
  SELECT id, title, description, due_date, priority, status, created_at
  FROM tasks
  WHERE id = ?
`);

const insertTaskStmt = db.prepare(`
  INSERT INTO tasks (title, description, due_date, priority, status)
  VALUES (@title, @description, @due_date, @priority, @status)
`);

const deleteTaskStmt = db.prepare(`
  DELETE FROM tasks
  WHERE id = ?
`);

function listTasks() {
  return listTasksStmt.all();
}

function createTask(payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  const { errors, fields } = validateTaskPayload(body, { partial: false });
  if (errors.length > 0) {
    throw new TaskValidationError(errors.join(' '));
  }

  const info = insertTaskStmt.run(fields);
  return getTaskByIdStmt.get(info.lastInsertRowid);
}

function updateTask(rawId, payload) {
  const id = parseTaskId(rawId);
  if (id === null) {
    throw new TaskValidationError('Invalid task id.');
  }

  const existing = getTaskByIdStmt.get(id);
  if (!existing) {
    throw new TaskNotFoundError();
  }

  const body = payload && typeof payload === 'object' ? payload : {};
  const { errors, fields } = validateTaskPayload(body, { partial: true });
  if (errors.length > 0) {
    throw new TaskValidationError(errors.join(' '));
  }

  const keys = Object.keys(fields);
  if (keys.length === 0) {
    throw new TaskValidationError('No valid fields provided to update.');
  }

  const assignments = keys.map((key) => `${key} = @${key}`).join(', ');
  db.prepare(`UPDATE tasks SET ${assignments} WHERE id = @id`).run({
    ...fields,
    id,
  });

  return getTaskByIdStmt.get(id);
}

function deleteTask(rawId) {
  const id = parseTaskId(rawId);
  if (id === null) {
    throw new TaskValidationError('Invalid task id.');
  }

  const info = deleteTaskStmt.run(id);
  if (info.changes === 0) {
    throw new TaskNotFoundError();
  }

  return { deleted: true, id };
}

module.exports = {
  TaskValidationError,
  TaskNotFoundError,
  listTasks,
  createTask,
  updateTask,
  deleteTask,
};
