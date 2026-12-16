const express = require('express');
const {
  TaskNotFoundError,
  TaskValidationError,
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} = require('../services/taskService');

const router = express.Router();

function handleRouteError(res, err) {
  if (err instanceof TaskValidationError || err instanceof TaskNotFoundError) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  throw err;
}

router.get('/', (req, res) => {
  res.json({ tasks: listTasks(req.userId) });
});

router.post('/', (req, res) => {
  try {
    const task = createTask(req.body, req.userId);
    return res.status(201).json({ task });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.patch('/:id', (req, res) => {
  try {
    const task = updateTask(req.params.id, req.body, req.userId);
    return res.json({ task });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

router.delete('/:id', (req, res) => {
  try {
    const result = deleteTask(req.params.id, req.userId);
    return res.json(result);
  } catch (err) {
    return handleRouteError(res, err);
  }
});

module.exports = router;
