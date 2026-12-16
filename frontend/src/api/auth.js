import {
  clearStoredSession,
  requestJson,
  setStoredSession,
} from './client';

export async function signup({ name, email, password }) {
  const data = await requestJson('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
    skipAuthClear: true,
  });
  setStoredSession(data);
  return data;
}

export async function login({ email, password }) {
  const data = await requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    skipAuthClear: true,
  });
  setStoredSession(data);
  return data;
}

export async function loginDemo() {
  const data = await requestJson('/api/auth/demo', {
    method: 'POST',
    skipAuthClear: true,
  });
  setStoredSession(data);
  return data;
}

export function logout() {
  clearStoredSession();
}
