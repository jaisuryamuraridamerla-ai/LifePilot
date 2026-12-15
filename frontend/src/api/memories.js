import { requestJson } from './client';

export async function fetchMemories(signal) {
  const data = await requestJson('/api/memories', { signal });

  return {
    configured: Boolean(data?.configured),
    bankId: data?.bankId || 'lifepilot-default-user',
    memories: Array.isArray(data?.memories) ? data.memories : [],
    reflection: typeof data?.reflection === 'string' ? data.reflection : '',
    message: typeof data?.message === 'string' ? data.message : '',
    warning: typeof data?.warning === 'string' ? data.warning : '',
  };
}
