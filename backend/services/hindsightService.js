const { HindsightClient } = require('@vectorize-io/hindsight-client');
const db = require('../db');

const PLACEHOLDER_KEY = 'your_hindsight_api_key_here';
const DEFAULT_BASE_URL = 'https://api.hindsight.ai';
const DEFAULT_BANK_ID = 'lifepilot-default-user';

function getUserBankId(userId, baseBankId = DEFAULT_BANK_ID) {
  if (Number.isSafeInteger(userId) && userId > 0) {
    return `${baseBankId}-u${userId}`;
  }
  return baseBankId;
}

function getHindsightConfig(userId = null) {
  const apiKey = (process.env.HINDSIGHT_API_KEY || '').trim();
  const baseUrl = (
    process.env.HINDSIGHT_BASE_URL ||
    process.env.HINDSIGHT_API_URL ||
    DEFAULT_BASE_URL
  ).trim();
  const baseBankId = (process.env.HINDSIGHT_BANK_ID || DEFAULT_BANK_ID).trim();
  const bankId = getUserBankId(userId, baseBankId);
  const configured = Boolean(apiKey && apiKey !== PLACEHOLDER_KEY);

  return { apiKey, baseUrl, bankId, configured };
}

function createHindsightClient(userId = null) {
  const { apiKey, baseUrl, bankId, configured } = getHindsightConfig(userId);
  if (!configured) {
    return { client: null, bankId, configured: false };
  }

  const client = new HindsightClient({
    baseUrl,
    apiKey,
  });

  return { client, bankId, configured: true };
}

function normalizeMemoryItem(item) {
  return {
    id: item.id || null,
    text: item.text || '',
    type: item.type || 'experience',
    context: item.context || null,
    date: item.occurred_start || item.mentioned_at || item.date || null,
  };
}

function listLocalMemories(userId, limit = 30) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return [];
  }
  const rows = db
    .prepare(
      `SELECT id, text, type, context, date, created_at
       FROM memories
       WHERE user_id = ?
       ORDER BY date DESC, id DESC
       LIMIT ?`,
    )
    .all(userId, limit);

  return rows.map((row) => ({
    id: `local-${row.id}`,
    text: row.text,
    type: row.type || 'experience',
    context: row.context || null,
    date: row.date || row.created_at,
  }));
}

function saveLocalMemory({ userId, text, type = 'experience', context = null }) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return null;
  }
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) {
    return null;
  }

  const existing = db
    .prepare(
      'SELECT id, text, type, context, date FROM memories WHERE user_id = ? AND text = ? LIMIT 1',
    )
    .get(userId, trimmed);
  if (existing) {
    return existing;
  }

  const today = new Date().toISOString().slice(0, 10);
  const info = db
    .prepare(
      `INSERT INTO memories (user_id, text, type, context, date)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(userId, trimmed, type, context, today);

  return db
    .prepare('SELECT id, text, type, context, date FROM memories WHERE id = ?')
    .get(info.lastInsertRowid);
}

function mergeUniqueMemories(primary, secondary, limit) {
  const seen = new Set();
  const merged = [];
  for (const item of [...primary, ...secondary]) {
    const key = (item?.text || '').trim().toLowerCase();
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(item);
    if (limit && merged.length >= limit) {
      break;
    }
  }
  return merged;
}

/**
 * Recall the most relevant past experiences/observations for a query, scoped per user.
 */
async function recallMemories(query, options = {}) {
  const userId = options.userId ?? null;
  const limit = options.limit || 6;
  const localMemories = listLocalMemories(userId, limit);
  const { client, bankId, configured } = createHindsightClient(userId);

  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  if (!trimmedQuery) {
    return { configured: true, hindsightConfigured: configured, memories: localMemories };
  }

  if (!configured || !client) {
    return {
      configured: true,
      hindsightConfigured: false,
      memories: localMemories,
    };
  }

  try {
    const response = await client.recall(bankId, trimmedQuery, {
      budget: options.budget || 'mid',
      maxTokens: options.maxTokens || 1500,
    });
    const rawResults = Array.isArray(response?.results) ? response.results : [];
    const remoteMemories = rawResults
      .slice(0, limit)
      .map(normalizeMemoryItem)
      .filter((m) => m.text.length > 0);

    return {
      configured: true,
      hindsightConfigured: true,
      memories: mergeUniqueMemories(remoteMemories, localMemories, limit),
    };
  } catch (err) {
    if (err?.statusCode === 404 || /not found/i.test(err?.message || '')) {
      return {
        configured: true,
        hindsightConfigured: true,
        memories: localMemories,
      };
    }
    console.warn('Hindsight recall failed (continuing with local memories):', err.message);
    return {
      configured: true,
      hindsightConfigured: true,
      memories: localMemories,
      error: err.message || 'Hindsight recall failed.',
    };
  }
}

/**
 * Store a useful user experience, preference, task outcome, or planning feedback per user.
 */
async function retainMemory(content, options = {}) {
  const userId = options.userId ?? null;
  const trimmedContent = typeof content === 'string' ? content.trim() : '';
  if (!trimmedContent) {
    return { configured: true, saved: false };
  }

  const localSaved = saveLocalMemory({
    userId,
    text: trimmedContent,
    type: options.type || 'experience',
    context: options.context || 'Planning note',
  });

  const { client, bankId, configured } = createHindsightClient(userId);
  if (!configured || !client) {
    return {
      configured: true,
      hindsightConfigured: false,
      saved: Boolean(localSaved),
      itemsCount: localSaved ? 1 : 0,
    };
  }

  try {
    const response = await client.retain(bankId, trimmedContent, {
      timestamp: options.timestamp || new Date(),
      context: options.context || 'LifePilot planning conversation',
      metadata: {
        source: 'lifepilot-chat',
        ...(userId ? { user_id: String(userId) } : {}),
        ...(options.metadata || {}),
      },
    });
    return {
      configured: true,
      hindsightConfigured: true,
      saved: Boolean(response?.success ?? true) || Boolean(localSaved),
      itemsCount: response?.items_count ?? 1,
    };
  } catch (err) {
    console.warn('Hindsight retain failed (stored locally):', err.message);
    return {
      configured: true,
      hindsightConfigured: true,
      saved: Boolean(localSaved),
      error: err.message || 'Hindsight retain failed.',
    };
  }
}

/**
 * Synthesize learned patterns about the user using Hindsight reflect().
 */
async function reflectMemories(query, options = {}) {
  const userId = options.userId ?? null;
  const { client, bankId, configured } = createHindsightClient(userId);
  if (!configured || !client) {
    return { configured: true, hindsightConfigured: false, text: '', basedOn: null };
  }

  const trimmedQuery =
    typeof query === 'string' && query.trim()
      ? query.trim()
      : 'Summarize the user work habits, scheduling preferences, time estimation patterns, and planning lessons learned.';

  try {
    const response = await client.reflect(bankId, trimmedQuery, {
      budget: options.budget || 'low',
      includeFacts: options.includeFacts ?? true,
    });
    return {
      configured: true,
      hindsightConfigured: true,
      text: (response?.text || '').trim(),
      basedOn: response?.based_on || null,
    };
  } catch (err) {
    if (err?.statusCode === 404 || /not found/i.test(err?.message || '')) {
      return {
        configured: true,
        hindsightConfigured: true,
        text: '',
        basedOn: null,
      };
    }
    console.warn('Hindsight reflect failed (continuing gracefully):', err.message);
    return {
      configured: true,
      hindsightConfigured: true,
      text: '',
      basedOn: null,
      error: err.message || 'Hindsight reflect failed.',
    };
  }
}

/**
 * List stored memory units for inspection, strictly scoped per user.
 */
async function listStoredMemories(limit = 30, options = {}) {
  const userId = options.userId ?? null;
  const localMemories = listLocalMemories(userId, limit);
  const { client, bankId, configured } = createHindsightClient(userId);
  if (!configured || !client) {
    return {
      configured: true,
      hindsightConfigured: false,
      bankId,
      memories: localMemories,
      total: localMemories.length,
    };
  }

  try {
    const response = await client.listMemories(bankId, { limit });
    const items = Array.isArray(response?.items) ? response.items : [];
    const remoteMemories = items
      .map(normalizeMemoryItem)
      .filter((m) => m.text.length > 0);
    const merged = mergeUniqueMemories(localMemories, remoteMemories, limit);
    return {
      configured: true,
      hindsightConfigured: true,
      bankId,
      memories: merged,
      total: merged.length,
    };
  } catch (err) {
    if (err?.statusCode === 404 || /not found/i.test(err?.message || '')) {
      return {
        configured: true,
        hindsightConfigured: true,
        bankId,
        memories: localMemories,
        total: localMemories.length,
      };
    }
    console.warn('Hindsight listMemories failed:', err.message);
    return {
      configured: true,
      hindsightConfigured: true,
      bankId,
      memories: localMemories,
      total: localMemories.length,
      error: err.message || 'Hindsight listMemories failed.',
    };
  }
}

module.exports = {
  getHindsightConfig,
  recallMemories,
  retainMemory,
  reflectMemories,
  listStoredMemories,
};
