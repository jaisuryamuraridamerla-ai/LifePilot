import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { logout } from './api/auth';
import {
  apiUrl,
  getStoredSession,
  subscribeUnauthorized,
} from './api/client';
import { fetchMemories } from './api/memories';
import { fetchTasks } from './api/tasks';
import AuthPage from './components/AuthPage';
import ChatPanel from './components/ChatPanel';
import MemoryInspector from './components/MemoryInspector';
import TaskManager from './components/TaskManager';

async function fetchBackendHealth(signal) {
  const response = await fetch(apiUrl('/api/health'), { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  if (data?.status === 'ok') {
    return {
      state: 'connected',
      message: data.message || 'LifePilot backend is running!',
    };
  }
  return {
    state: 'error',
    message: 'Backend returned an unexpected health status.',
  };
}

function formatHeaderDate(date) {
  const weekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
  })
    .format(date)
    .toUpperCase();
  const month = new Intl.DateTimeFormat('en-US', {
    month: 'short',
  })
    .format(date)
    .toUpperCase();
  const day = date.getDate();
  return `${weekday}, ${month} ${day}`;
}

function App() {
  const [session, setSession] = useState(() => getStoredSession());

  const [health, setHealth] = useState({
    state: 'loading',
    message: '',
  });

  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(() =>
    Boolean(getStoredSession()?.token),
  );
  const [tasksError, setTasksError] = useState('');

  const [memoriesData, setMemoriesData] = useState(null);
  const [memoriesLoading, setMemoriesLoading] = useState(() =>
    Boolean(getStoredSession()?.token),
  );
  const [memoriesError, setMemoriesError] = useState('');
  const [headerDateLabel] = useState(() => formatHeaderDate(new Date()));

  const loadTasks = useCallback(async (signal) => {
    setTasksLoading(true);
    setTasksError('');
    try {
      const data = await fetchTasks(signal);
      setTasks(data);
    } catch (error) {
      if (error.name !== 'AbortError') {
        setTasksError(error.message || 'Unable to load tasks from backend.');
      }
    } finally {
      setTasksLoading(false);
    }
  }, []);

  const loadMemories = useCallback(async (signal) => {
    setMemoriesLoading(true);
    setMemoriesError('');
    try {
      const data = await fetchMemories(signal);
      setMemoriesData(data);
    } catch (error) {
      if (error.name !== 'AbortError') {
        setMemoriesError(
          error.message || 'Unable to load memories from backend.',
        );
      }
    } finally {
      setMemoriesLoading(false);
    }
  }, []);

  const handleRetryHealth = () => {
    setHealth({ state: 'loading', message: '' });
    fetchBackendHealth()
      .then(setHealth)
      .catch(() => {
        setHealth({
          state: 'error',
          message: 'Unable to reach backend at /api/health.',
        });
      });
  };

  const handleTasksUpdatedFromChat = useCallback(
    async (latestTasks) => {
      if (Array.isArray(latestTasks)) {
        setTasks(latestTasks);
        setTasksError('');
        return;
      }
      await loadTasks();
    },
    [loadTasks],
  );

  const handleAuthenticated = useCallback((nextSession) => {
    setTasks([]);
    setTasksLoading(true);
    setTasksError('');
    setMemoriesData(null);
    setMemoriesLoading(true);
    setMemoriesError('');
    setSession(nextSession);
  }, []);

  const handleSignOut = useCallback(() => {
    logout();
    setTasks([]);
    setTasksError('');
    setMemoriesData(null);
    setMemoriesError('');
    setSession(null);
  }, []);

  useEffect(() => {
    return subscribeUnauthorized(() => {
      setTasks([]);
      setTasksError('');
      setMemoriesData(null);
      setMemoriesError('');
      setSession(null);
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchBackendHealth(controller.signal)
      .then(setHealth)
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setHealth({
            state: 'error',
            message: 'Unable to reach backend at /api/health.',
          });
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!session?.token) {
      return undefined;
    }

    const controller = new AbortController();

    fetchTasks(controller.signal)
      .then((data) => {
        setTasks(data);
        setTasksError('');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setTasksError(error.message || 'Unable to load tasks from backend.');
        }
      })
      .finally(() => {
        setTasksLoading(false);
      });

    fetchMemories(controller.signal)
      .then((data) => {
        setMemoriesData(data);
        setMemoriesError('');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setMemoriesError(
            error.message || 'Unable to load memories from backend.',
          );
        }
      })
      .finally(() => {
        setMemoriesLoading(false);
      });

    return () => controller.abort();
  }, [session?.token, session?.user?.id]);

  if (!session?.token) {
    return (
      <AuthPage
        health={health}
        onRetryHealth={handleRetryHealth}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="app-shell">
      <div className="workspace-frame" key={session.user?.id || 'user'}>
        <header className="workspace-header">
          <div className="workspace-header__intro">
            <div className="eyebrow-row">
              <span className="eyebrow-rule" aria-hidden="true" />
              <span className="eyebrow-text">DAILY OVERVIEW</span>
            </div>
            <h1 className="workspace-title">Your workspace</h1>
            <p className="workspace-subtitle">
              Plan your day, track what&apos;s next, and pick up where you left
              off.
            </p>
          </div>

          <div className="workspace-header__meta">
            <div className="date-pill" aria-label="Today's date">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                className="ui-icon"
                aria-hidden="true"
              >
                <rect
                  x="3.5"
                  y="4.5"
                  width="17"
                  height="16"
                  rx="2.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M8 2.75V6M16 2.75V6M3.5 9.5H20.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <span>{headerDateLabel}</span>
            </div>

            <div className="user-pill" title={session.user?.email || ''}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                className="ui-icon"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="8"
                  r="3.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M5 19.5C5.9 16.3 8.7 14.5 12 14.5C15.3 14.5 18.1 16.3 19 19.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <span className="user-pill__name">
                {session.user?.name || 'Workspace'}
              </span>
            </div>

            <button
              type="button"
              className="signout-btn"
              onClick={handleSignOut}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                className="ui-icon"
                aria-hidden="true"
              >
                <path
                  d="M15 4H18.5C19.33 4 20 4.67 20 5.5V18.5C20 19.33 19.33 20 18.5 20H15"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path
                  d="M10 16L14 12L10 8M14 12H4"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="bento-grid">
          <div className="bento-left">
            <ChatPanel
              onTasksUpdated={handleTasksUpdatedFromChat}
              onMemorySaved={() => loadMemories()}
            />
          </div>

          <div className="bento-right">
            <TaskManager
              tasks={tasks}
              setTasks={setTasks}
              loading={tasksLoading}
              loadError={tasksError}
              onRetryLoad={() => loadTasks()}
            />
            <MemoryInspector
              data={memoriesData}
              loading={memoriesLoading}
              error={memoriesError}
              onRefresh={() => loadMemories()}
            />
          </div>
        </main>

        <footer className="workspace-footer">
          <span className="footer-brand">
            LifePilot / {session.user?.name ? `${session.user.name}'s workspace` : 'Personal workspace'}
          </span>

          <div className="footer-status" aria-live="polite">
            {health.state === 'loading' && (
              <span className="footer-status__pill">
                <progress
                  aria-label="Checking backend connection"
                  className="loading-spinner"
                />
                <span>CONNECTING</span>
              </span>
            )}

            {health.state === 'connected' && (
              <span className="footer-status__pill footer-status__pill--connected">
                <span className="status-dot" aria-hidden="true" />
                <span>BACKEND LIVE</span>
              </span>
            )}

            {health.state === 'error' && (
              <span className="footer-status__group">
                <span className="footer-status__pill footer-status__pill--error">
                  <span className="status-dot" aria-hidden="true" />
                  <span>DISCONNECTED</span>
                </span>
                <button
                  type="button"
                  className="retry-btn"
                  onClick={handleRetryHealth}
                >
                  Retry
                </button>
              </span>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
