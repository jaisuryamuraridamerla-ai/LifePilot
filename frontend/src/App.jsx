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

  const activeTasks = tasks.filter((t) => t.status !== 'completed').length;
  const memoriesCount = memoriesData?.configured
    ? memoriesData.memories?.length || 0
    : 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-group">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              className="brand-logo"
              aria-hidden="true"
            >
              <rect
                x="2.75"
                y="2.75"
                width="18.5"
                height="18.5"
                rx="5"
                stroke="#111827"
                strokeWidth="1.5"
              />
              <path
                d="M12 6.25V8.5M12 15.5V17.75M6.25 12H8.5M15.5 12H17.75"
                stroke="#111827"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M14.75 9.25L12.7 12.7L9.25 14.75L11.3 11.3L14.75 9.25Z"
                stroke="#4F46E5"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <h1 className="brand-wordmark">LifePilot</h1>
          </div>

          <div className="status-panel">
            {health.state === 'loading' && (
              <div className="status-badge status-badge--loading">
                <progress
                  aria-label="Checking backend connection"
                  className="loading-spinner"
                />
                <span>Connecting…</span>
              </div>
            )}

            <div aria-live="polite">
              {health.state === 'connected' && (
                <div className="status-badge status-badge--connected">
                  <span className="status-dot" aria-hidden="true" />
                  <span>Backend Live</span>
                </div>
              )}

              {health.state === 'error' && (
                <div className="status-badge status-badge--error">
                  <span className="status-dot" aria-hidden="true" />
                  <span>Disconnected</span>
                </div>
              )}
            </div>

            {health.state === 'error' && (
              <button
                type="button"
                className="retry-btn"
                onClick={handleRetryHealth}
              >
                Retry
              </button>
            )}
          </div>
        </div>

        <dl className="stats-strip" aria-label="Workspace overview">
          <div className="stat-pill">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              className="ui-icon"
              aria-hidden="true"
            >
              <rect
                x="4"
                y="4"
                width="16"
                height="16"
                rx="3.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M8.5 12L10.75 14.25L15.5 9.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <dt className="stat-pill__label">Active Tasks</dt>
            <dd className="stat-pill__value">{activeTasks}</dd>
          </div>
          <div className="stat-pill">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              className="ui-icon"
              aria-hidden="true"
            >
              <path
                d="M12 4L4 8L12 12L20 8L12 4Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M4 12L12 16L20 12"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M4 16L12 20L20 16"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <dt className="stat-pill__label">Memories</dt>
            <dd className="stat-pill__value">{memoriesCount}</dd>
          </div>
        </dl>
      </header>

      <main className="bento-grid">
        <div className="bento-left">
          <ChatPanel
            backendConnected={health.state === 'connected'}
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
    </div>
  );
}

export default App;
