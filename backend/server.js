require('dotenv').config();
const express = require('express');
const cors = require('cors');
require('./db');
const tasksRouter = require('./routes/tasks');
const chatRouter = require('./routes/chat');
const memoriesRouter = require('./routes/memories');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

/**
 * Health check endpoint for verifying backend connectivity.
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'LifePilot backend is running!',
  });
});

app.use('/api/tasks', tasksRouter);
app.use('/api/chat', chatRouter);
app.use('/api/memories', memoriesRouter);

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error.' });
});

app.listen(PORT, () => {
  console.log(`LifePilot backend listening on http://localhost:${PORT}`);
});
