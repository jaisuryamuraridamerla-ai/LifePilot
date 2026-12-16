require('dotenv').config();
const express = require('express');
const cors = require('cors');
require('./db');
const { requireAuth } = require('./middleware/auth');
const authRouter = require('./routes/auth');
const tasksRouter = require('./routes/tasks');
const chatRouter = require('./routes/chat');
const memoriesRouter = require('./routes/memories');

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  /**
   * Public health check endpoint for verifying backend connectivity.
   */
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      message: 'LifePilot backend is running!',
    });
  });

  app.use('/api/auth', authRouter);

  app.use('/api/tasks', requireAuth, tasksRouter);
  app.use('/api/chat', requireAuth, chatRouter);
  app.use('/api/memories', requireAuth, memoriesRouter);

  app.use((req, res) => {
    res.status(404).json({
      error: `Route not found: ${req.method} ${req.originalUrl}`,
    });
  });

  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const app = createApp();

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`LifePilot backend listening on http://localhost:${PORT}`);
  });
}

module.exports = { app, createApp };
