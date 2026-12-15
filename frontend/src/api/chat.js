import { requestJson } from './client';

export async function sendChatMessage({ message, history, signal }) {
  return requestJson('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history }),
    signal,
  });
}
