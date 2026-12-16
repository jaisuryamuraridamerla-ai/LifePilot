const express = require('express');
const {
  getHindsightConfig,
  listStoredMemories,
  recallMemories,
  reflectMemories,
} = require('../services/hindsightService');

const router = express.Router();

const DEFAULT_RECALL_QUERY =
  'user work habits, focus hours, time estimates, deadlines, and planning feedback';
const DEFAULT_REFLECT_QUERY =
  'Summarize what LifePilot has learned about the user work habits, scheduling preferences, time estimation patterns, and planning lessons.';

router.get('/', async (req, res) => {
  const userId = req.userId;
  const { bankId, configured: hindsightConfigured } = getHindsightConfig(userId);

  const query =
    typeof req.query.query === 'string' && req.query.query.trim()
      ? req.query.query.trim()
      : DEFAULT_RECALL_QUERY;
  const reflectQuery =
    typeof req.query.reflectQuery === 'string' && req.query.reflectQuery.trim()
      ? req.query.reflectQuery.trim()
      : DEFAULT_REFLECT_QUERY;

  const [storedResult, recalledResult, reflectResult] = await Promise.all([
    listStoredMemories(30, { userId }),
    recallMemories(query, { limit: 15, userId }),
    reflectMemories(reflectQuery, { userId }),
  ]);

  const memories =
    storedResult.memories.length > 0
      ? storedResult.memories
      : recalledResult.memories;

  const warnings = [
    storedResult.error,
    recalledResult.error,
    reflectResult.error,
  ].filter(Boolean);

  return res.json({
    configured: true,
    hindsightConfigured,
    bankId,
    memories,
    recalledMemories: recalledResult.memories,
    reflection: reflectResult.text || '',
    basedOn: reflectResult.basedOn || null,
    ...(warnings.length > 0 ? { warning: warnings[0] } : {}),
  });
});

module.exports = router;
