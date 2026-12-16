import { requestJson } from './client';

export async function sendChatMessage({ message, history, signal }) {
  return requestJson('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history }),
    signal,
  });
}

export async function fetchChatHistory(signal) {
  const data = await requestJson('/api/chat/history', { signal });
  return Array.isArray(data?.messages) ? data.messages : [];
}

export async function clearChatHistory() {
  return requestJson('/api/chat/history', {
    method: 'DELETE',
  });
}
