import { useCallback, useEffect, useState } from 'react'
import './App.css'
import { apiUrl } from './api/client'
import { fetchMemories } from './api/memories'
import { fetchTasks } from './api/tasks'
import ChatPanel from './components/ChatPanel'
import MemoryInspector from './components/MemoryInspector'
import TaskManager from './components/TaskManager'

async function fetchBackendHealth(signal) {
  const response = await fetch(apiUrl('/api/health'), { signal })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  const data = await response.json()
  if (data?.status === 'ok') {
    return {
      state: 'connected',
      message: data.message || 'LifePilot backend is running!',
    }
  }
  return {
    state: 'error',
    message: 'Backend returned an unexpected health status.',
  }
}

function App() {
  const [health, setHealth] = useState({
    state: 'loading',
    message: '',
  })

  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [tasksError, setTasksError] = useState('')

  const [memoriesData, setMemoriesData] = useState(null)
  const [memoriesLoading, setMemoriesLoading] = useState(true)
  const [memoriesError, setMemoriesError] = useState('')

  const loadTasks = useCallback(async (signal) => {
    setTasksLoading(true)
    setTasksError('')
    try {
      const data = await fetchTasks(signal)
      setTasks(data)
    } catch (error) {
      if (error.name !== 'AbortError') {
        setTasksError(error.message || 'Unable to load tasks from backend.')
      }
    } finally {
      setTasksLoading(false)
    }
  }, [])

  const loadMemories = useCallback(async (signal) => {
    setMemoriesLoading(true)
    setMemoriesError('')
    try {
      const data = await fetchMemories(signal)
      setMemoriesData(data)
    } catch (error) {
      if (error.name !== 'AbortError') {
        setMemoriesError(
          error.message || 'Unable to load memories from backend.',
        )
      }
    } finally {
      setMemoriesLoading(false)
    }
  }, [])

  const handleRetryHealth = () => {
    setHealth({ state: 'loading', message: '' })
    fetchBackendHealth()
      .then(setHealth)
      .catch(() => {
        setHealth({
          state: 'error',
          message: 'Unable to reach backend at /api/health.',
        })
      })
  }

  const handleTasksUpdatedFromChat = useCallback(
    async (latestTasks) => {
      if (Array.isArray(latestTasks)) {
        setTasks(latestTasks)
        setTasksError('')
        return
      }
      await loadTasks()
    },
    [loadTasks],
  )

  useEffect(() => {
    const controller = new AbortController()
    fetchBackendHealth(controller.signal)
      .then(setHealth)
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setHealth({
            state: 'error',
            message: 'Unable to reach backend at /api/health.',
          })
        }
      })

    fetchTasks(controller.signal)
      .then((data) => {
        setTasks(data)
        setTasksError('')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setTasksError(error.message || 'Unable to load tasks from backend.')
        }
      })
      .finally(() => {
        setTasksLoading(false)
      })

    fetchMemories(controller.signal)
      .then((data) => {
        setMemoriesData(data)
        setMemoriesError('')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setMemoriesError(
            error.message || 'Unable to load memories from backend.',
          )
        }
      })
      .finally(() => {
        setMemoriesLoading(false)
      })

    return () => controller.abort()
  }, [])

  return (
    <main className="app-shell">
      <header className="hero-card">
        <div className="hero-copy">
          <h1 className="title">LifePilot</h1>
          <p className="tagline">
            Learn from yesterday. Plan better for tomorrow.
          </p>
        </div>

        <div className="status-panel">
          {health.state === 'loading' && (
            <div className="status-badge status-badge--loading">
              <progress
                aria-label="Checking backend connection"
                className="loading-spinner"
              />
              <span>Checking backend connection…</span>
            </div>
          )}

          <div aria-live="polite">
            {health.state === 'connected' && (
              <div className="status-badge status-badge--connected">
                <span className="status-dot" aria-hidden="true" />
                <span>Backend Connected</span>
              </div>
            )}

            {health.state === 'error' && (
              <div className="status-badge status-badge--error">
                <span className="status-dot" aria-hidden="true" />
                <span>Backend Disconnected</span>
              </div>
            )}
          </div>

          {health.state === 'error' && (
            <button
              type="button"
              className="retry-btn"
              onClick={handleRetryHealth}
            >
              Retry Connection
            </button>
          )}
        </div>
      </header>

      <div className="workspace-grid">
        <TaskManager
          tasks={tasks}
          setTasks={setTasks}
          loading={tasksLoading}
          loadError={tasksError}
          onRetryLoad={() => loadTasks()}
        />
        <ChatPanel
          onTasksUpdated={handleTasksUpdatedFromChat}
          onMemorySaved={() => loadMemories()}
        />
      </div>

      <MemoryInspector
        data={memoriesData}
        loading={memoriesLoading}
        error={memoriesError}
        onRefresh={() => loadMemories()}
      />
    </main>
  )
}

export default App
