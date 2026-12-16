import { useEffect, useId, useRef, useState } from 'react';
import {
  clearChatHistory,
  fetchChatHistory,
  sendChatMessage,
} from '../api/chat';

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatMessageTime(timestamp) {
  if (!timestamp) {
    return timeFormatter.format(new Date());
  }
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return timeFormatter.format(date);
}

const createInitialMessages = () => [
  {
    id: 'welcome',
    role: 'assistant',
    text: 'I am LifePilot. Share what you are working on, ask me to structure your day, or update task priorities.',
    createdAt: Date.now(),
    tasksUpdated: false,
    usedMemories: [],
    memorySaved: false,
  },
];

function AssistantAvatar() {
  return (
    <span className="lp-avatar" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <rect
          x="5.5"
          y="5.5"
          width="13"
          height="13"
          rx="2.5"
          transform="rotate(45 12 12)"
          stroke="#111827"
          strokeWidth="1.6"
        />
        <path
          d="M14.8 9.2L12.7 12.7L9.2 14.8L11.3 11.3L14.8 9.2Z"
          fill="#4F46E5"
          stroke="#4F46E5"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function ChatPanel({ onTasksUpdated, onMemorySaved }) {
  const headingId = useId();
  const inputId = useId();
  const formRef = useRef(null);
  const textareaRef = useRef(null);
  const messagesEndRef = useRef(null);

  const [messages, setMessages] = useState(createInitialMessages);
  const [draft, setDraft] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [error, setError] = useState('');
  const [liveStatus, setLiveStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchChatHistory(controller.signal)
      .then((history) => {
        if (history.length > 0) {
          setMessages([...createInitialMessages(), ...history]);
        }
      })
      .catch(() => {
        // Keep initial greeting if history fetch aborts or fails
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages, isThinking]);

  const submitMessage = async (rawText) => {
    const text = rawText.trim();
    if (isThinking) {
      return;
    }
    if (!text) {
      textareaRef.current?.focus();
      return;
    }

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      createdAt: Date.now(),
      tasksUpdated: false,
      usedMemories: [],
      memorySaved: false,
    };

    const historyForApi = messages
      .filter((msg) => msg.id !== 'welcome')
      .map((msg) => ({
        role: msg.role,
        text: msg.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setError('');
    setIsThinking(true);

    try {
      const data = await sendChatMessage({
        message: text,
        history: historyForApi,
      });

      const usedMemories = Array.isArray(data.usedMemories)
        ? data.usedMemories
        : [];
      const memorySaved = Boolean(data.memorySaved);

      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'Done.',
        createdAt: Date.now(),
        tasksUpdated: Boolean(data.tasksUpdated),
        usedMemories,
        memorySaved,
      };

      setMessages((prev) => [...prev, assistantMsg]);

      const announcements = ['LifePilot replied.'];
      if (data.tasksUpdated) {
        await onTasksUpdated(data.tasks);
        announcements.push('Task list updated.');
      }
      if (memorySaved) {
        await onMemorySaved?.();
        announcements.push('New experience saved to Hindsight.');
      }
      setLiveStatus(announcements.join(' '));
    } catch (err) {
      setError(err.message || 'Unable to reach LifePilot chat.');
      setLiveStatus('Chat request failed.');
    } finally {
      setIsThinking(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submitMessage(draft);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.keyCode === 229) {
        return;
      }
      formRef.current?.requestSubmit();
    }
  };

  const handleClearChat = async () => {
    setMessages(createInitialMessages());
    setError('');
    setLiveStatus('Conversation cleared.');
    try {
      await clearChatHistory();
    } catch {
      // Ignore clear error so local UI still resets cleanly
    }
  };

  return (
    <section className="panel chat-panel" aria-labelledby={headingId}>
      <div className="visually-hidden" aria-live="polite">
        {liveStatus}
      </div>

      <div className="panel-header">
        <div className="panel-heading-group">
          <span className="panel-icon-box" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              className="panel-heading-icon"
            >
              <path
                d="M21 11.5C21 16.19 16.97 20 12 20C10.56 20 9.2 19.68 8 19.12L3.5 20.5L4.82 16.58C3.68 15.18 3 13.42 3 11.5C3 6.81 7.03 3 12 3C16.97 3 21 6.81 21 11.5Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M8.5 10.5H15.5M8.5 13.5H13"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </span>

          <div className="panel-title-stack">
            <h2 id={headingId} className="panel-title">
              Chat
            </h2>
            <p className="panel-subtitle">
              Plan, ask, and think things through.
            </p>
          </div>
        </div>

        <div className="panel-header-actions">
          {messages.length > 1 && (
            <button
              type="button"
              className="icon-btn"
              onClick={handleClearChat}
              disabled={isThinking}
              aria-label="Reset conversation"
              title="Reset conversation"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                className="ui-icon"
                aria-hidden="true"
              >
                <path
                  d="M3 12A9 9 0 1 0 5.64 5.64L3 8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M3 3V8H8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="chat-log" role="log" aria-label="Conversation history">
        <div className="chat-day-divider" aria-hidden="true">
          <span className="chat-day-divider__line" />
          <span className="chat-day-divider__label">TODAY</span>
          <span className="chat-day-divider__line" />
        </div>

        <ul className="chat-messages">
          {messages.map((msg) => {
            const memoryCount = msg.usedMemories?.length || 0;
            const isUser = msg.role === 'user';
            const timeLabel = formatMessageTime(msg.createdAt);

            if (isUser) {
              return (
                <li
                  key={msg.id}
                  className="chat-entry chat-entry--user"
                >
                  <div className="chat-entry__meta chat-entry__meta--user">
                    <span className="chat-sender">You</span>
                    <span className="chat-timestamp">{timeLabel}</span>
                  </div>
                  <div className="chat-bubble chat-bubble--user">
                    <p className="chat-bubble__text">{msg.text}</p>
                  </div>
                </li>
              );
            }

            return (
              <li
                key={msg.id}
                className="chat-entry chat-entry--assistant"
              >
                <div className="chat-assistant-row">
                  <AssistantAvatar />
                  <div className="chat-assistant-content">
                    <div className="chat-entry__meta">
                      <span className="chat-sender">LifePilot</span>
                      <span className="chat-timestamp">{timeLabel}</span>
                      {(msg.tasksUpdated || msg.memorySaved) && (
                        <div className="chat-inline-tags">
                          {msg.tasksUpdated && (
                            <span className="inline-tag">
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                aria-hidden="true"
                              >
                                <path
                                  d="M5 13L9 17L19 7"
                                  stroke="currentColor"
                                  strokeWidth="1.6"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                              <span>Tasks synced</span>
                            </span>
                          )}
                          {msg.memorySaved && (
                            <span className="inline-tag inline-tag--memory">
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                aria-hidden="true"
                              >
                                <path
                                  d="M6 4H18C18.55 4 19 4.45 19 5V20L12 16L5 20V5C5 4.45 5.45 4 6 4Z"
                                  stroke="currentColor"
                                  strokeWidth="1.6"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                              <span>Saved to Hindsight</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="chat-bubble--assistant">
                      <p className="chat-assistant-text">{msg.text}</p>

                      {memoryCount > 0 && (
                        <details className="memory-disclosure">
                          <summary className="memory-disclosure__summary">
                            <svg
                              width="14"
                              height="14"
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
                            </svg>
                            <span>
                              Recalled {memoryCount} Hindsight{' '}
                              {memoryCount === 1 ? 'memory' : 'memories'}
                            </span>
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              className="memory-disclosure__chevron"
                              aria-hidden="true"
                            >
                              <path
                                d="M6 9L12 15L18 9"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </summary>
                          <ul className="memory-disclosure__list">
                            {msg.usedMemories.map((mem, idx) => (
                              <li
                                key={mem.id || `${msg.id}-mem-${idx}`}
                                className="memory-disclosure__item"
                              >
                                <span className="memory-disclosure__type">
                                  {mem.type || 'experience'}
                                </span>
                                <span>{mem.text}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}

          {isThinking && (
            <li className="chat-entry chat-entry--assistant">
              <div className="chat-assistant-row">
                <AssistantAvatar />
                <div className="chat-assistant-content">
                  <div className="chat-entry__meta">
                    <span className="chat-sender">LifePilot</span>
                  </div>
                  <div className="chat-bubble--assistant">
                    <div className="chat-thinking" role="status">
                      <span className="typing-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span className="visually-hidden">
                        LifePilot is thinking
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          )}
        </ul>
        <div ref={messagesEndRef} />
      </div>

      <div className="chat-dock">
        {error && (
          <div role="alert" className="alert-banner">
            {error}
          </div>
        )}

        <form ref={formRef} className="chat-form" onSubmit={handleSubmit}>
          <label htmlFor={inputId} className="visually-hidden">
            Message LifePilot
          </label>
          <textarea
            ref={textareaRef}
            id={inputId}
            name="message"
            rows={1}
            className="chat-textarea"
            placeholder="Message LifePilot..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isThinking}
            enterKeyHint="send"
          />
          <button
            type="submit"
            className="send-btn"
            disabled={isThinking}
            aria-label={isThinking ? 'Sending message' : 'Send message'}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 19V5M12 5L6 11M12 5L18 11"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </form>
      </div>
    </section>
  );
}

export default ChatPanel;
