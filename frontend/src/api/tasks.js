import { requestJson } from './client';

export async function fetchTasks(signal) {
  const data = await requestJson('/api/tasks', { signal });
  return Array.isArray(data?.tasks) ? data.tasks : [];
}

export async function createTask(payload) {
  const data = await requestJson('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.task;
}

export async function updateTask(id, payload) {
  const data = await requestJson(`/api/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.task;
}

export async function deleteTask(id) {
  return requestJson(`/api/tasks/${id}`, {
    method: 'DELETE',
  });
}
