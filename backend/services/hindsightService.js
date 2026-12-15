const { HindsightClient } = require('@vectorize-io/hindsight-client');

const PLACEHOLDER_KEY = 'your_hindsight_api_key_here';
const DEFAULT_BASE_URL = 'https://api.hindsight.ai';
const DEFAULT_BANK_ID = 'lifepilot-default-user';

function getHindsightConfig() {
  const apiKey = (process.env.HINDSIGHT_API_KEY || '').trim();
  const baseUrl = (
    process.env.HINDSIGHT_BASE_URL ||
    process.env.HINDSIGHT_API_URL ||
    DEFAULT_BASE_URL
  ).trim();
  const bankId = (process.env.HINDSIGHT_BANK_ID || DEFAULT_BANK_ID).trim();
  const configured = Boolean(apiKey && apiKey !== PLACEHOLDER_KEY);

  return { apiKey, baseUrl, bankId, configured };
}

function createHindsightClient() {
  const { apiKey, baseUrl, bankId, configured } = getHindsightConfig();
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

/**
 * Recall the most relevant past experiences/observations for a query.
 */
async function recallMemories(query, options = {}) {
  const { client, bankId, configured } = createHindsightClient();
  if (!configured || !client) {
    return { configured: false, memories: [] };
  }

  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  if (!trimmedQuery) {
    return { configured: true, memories: [] };
  }

  try {
    const response = await client.recall(bankId, trimmedQuery, {
      budget: options.budget || 'mid',
      maxTokens: options.maxTokens || 1500,
    });
    const rawResults = Array.isArray(response?.results) ? response.results : [];
    const limit = options.limit || 6;
    const memories = rawResults
      .slice(0, limit)
      .map(normalizeMemoryItem)
      .filter((m) => m.text.length > 0);

    return { configured: true, memories };
  } catch (err) {
    console.warn('Hindsight recall failed (continuing without memories):', err.message);
    return {
      configured: true,
      memories: [],
      error: err.message || 'Hindsight recall failed.',
    };
  }
}

/**
 * Store a useful user experience, preference, task outcome, or planning feedback.
 */
async function retainMemory(content, options = {}) {
  const { client, bankId, configured } = createHindsightClient();
  if (!configured || !client) {
    return { configured: false, saved: false };
  }

  const trimmedContent = typeof content === 'string' ? content.trim() : '';
  if (!trimmedContent) {
    return { configured: true, saved: false };
  }

  try {
    const response = await client.retain(bankId, trimmedContent, {
      timestamp: options.timestamp || new Date(),
      context: options.context || 'LifePilot planning conversation',
      metadata: {
        source: 'lifepilot-chat',
        ...(options.metadata || {}),
      },
    });
    return {
      configured: true,
      saved: Boolean(response?.success ?? true),
      itemsCount: response?.items_count ?? 1,
    };
  } catch (err) {
    console.warn('Hindsight retain failed (continuing gracefully):', err.message);
    return {
      configured: true,
      saved: false,
      error: err.message || 'Hindsight retain failed.',
    };
  }
}

/**
 * Synthesize learned patterns about the user using Hindsight reflect().
 */
async function reflectMemories(query, options = {}) {
  const { client, bankId, configured } = createHindsightClient();
  if (!configured || !client) {
    return { configured: false, text: '', basedOn: null };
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
      text: (response?.text || '').trim(),
      basedOn: response?.based_on || null,
    };
  } catch (err) {
    console.warn('Hindsight reflect failed (continuing gracefully):', err.message);
    return {
      configured: true,
      text: '',
      basedOn: null,
      error: err.message || 'Hindsight reflect failed.',
    };
  }
}

/**
 * List stored memory units for inspection.
 */
async function listStoredMemories(limit = 30) {
  const { client, bankId, configured } = createHindsightClient();
  if (!configured || !client) {
    return { configured: false, bankId, memories: [], total: 0 };
  }

  try {
    const response = await client.listMemories(bankId, { limit });
    const items = Array.isArray(response?.items) ? response.items : [];
    return {
      configured: true,
      bankId,
      memories: items.map(normalizeMemoryItem).filter((m) => m.text.length > 0),
      total: typeof response?.total === 'number' ? response.total : items.length,
    };
  } catch (err) {
    if (err?.statusCode === 404 || /not found/i.test(err?.message || '')) {
      return {
        configured: true,
        bankId,
        memories: [],
        total: 0,
      };
    }
    console.warn('Hindsight listMemories failed:', err.message);
    return {
      configured: true,
      bankId,
      memories: [],
      total: 0,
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
