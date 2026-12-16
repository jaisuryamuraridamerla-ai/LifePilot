const API_BASE_URL = (import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

export const AUTH_STORAGE_KEY = 'lifepilot_auth_session';

const unauthorizedListeners = new Set();

export function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

export function getStoredSession() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      parsed.user &&
      typeof parsed.user === 'object'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredSession(session) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  if (!session || !session.token || !session.user) {
    clearStoredSession();
    return;
  }
  window.localStorage.setItem(
    AUTH_STORAGE_KEY,
    JSON.stringify({ token: session.token, user: session.user }),
  );
}

export function clearStoredSession() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
}

export function subscribeUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyUnauthorized() {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

export async function requestJson(path, options = {}) {
  const { skipAuthClear = false, ...fetchOptions } = options;
  const session = getStoredSession();
  const token = session?.token || '';

  const headers = {
    ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(fetchOptions.headers || {}),
  };

  const response = await fetch(apiUrl(path), {
    ...fetchOptions,
    headers,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.status === 401 && !skipAuthClear) {
    clearStoredSession();
    notifyUnauthorized();
  }

  if (!response.ok) {
    throw new Error(
      data?.error || `Request failed with HTTP ${response.status}`,
    );
  }

  return data;
}
