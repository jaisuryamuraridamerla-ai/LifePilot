import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { apiUrl } from './api/client';
import { fetchMemories } from './api/memories';
import { fetchTasks } from './api/tasks';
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
  const [health, setHealth] = useState({
    state: 'loading',
    message: '',
  });

  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState('');

  const [memoriesData, setMemoriesData] = useState(null);
  const [memoriesLoading, setMemoriesLoading] = useState(true);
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
  }, []);

  return (
    <div className="app-shell">
      <div className="workspace-frame">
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
          <span className="footer-brand">LifePilot / Personal workspace</span>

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
