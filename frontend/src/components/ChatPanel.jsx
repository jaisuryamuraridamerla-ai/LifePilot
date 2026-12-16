import { useEffect, useId, useRef, useState } from 'react';
import { sendChatMessage } from '../api/chat';

const INITIAL_MESSAGES = [
  {
    id: 'welcome',
    role: 'assistant',
    text: 'Hi! I am LifePilot. Tell me what you are working on or ask me to plan your day, add tasks, or update priorities.',
    tasksUpdated: false,
    usedMemories: [],
    memorySaved: false,
  },
];

const QUICK_PROMPTS = [
  {
    label: 'Plan my day',
    prompt: 'Look at my tasks and help me plan a realistic schedule for today.',
  },
  {
    label: 'Add a hackathon prep task',
    prompt:
      'Add a high-priority task to finish my hackathon pitch deck by tomorrow.',
  },
  {
    label: 'What should I tackle first?',
    prompt:
      'Based on my pending tasks and past patterns, what should I focus on first?',
  },
];

function ChatPanel({ onTasksUpdated, onMemorySaved }) {
  const headingId = useId();
  const inputId = useId();
  const formRef = useRef(null);
  const textareaRef = useRef(null);
  const messagesEndRef = useRef(null);

  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [draft, setDraft] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [error, setError] = useState('');
  const [liveStatus, setLiveStatus] = useState('');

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

  const handleClearChat = () => {
    setMessages(INITIAL_MESSAGES);
    setError('');
    setLiveStatus('Conversation cleared.');
  };

  return (
    <section
      className="panel chat-panel"
      aria-labelledby={headingId}
    >
      <div className="visually-hidden" aria-live="polite">
        {liveStatus}
      </div>

      <div className="panel-header">
        <div className="panel-heading-group">
          <span className="panel-icon panel-icon--indigo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3C7.03 3 3 6.58 3 11C3 13.38 4.17 15.52 6.02 16.98L5.2 20.5L8.92 18.78C9.9 19.05 10.93 19.2 12 19.2C16.97 19.2 21 15.62 21 11.2C21 6.78 16.97 3 12 3Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path
                d="M9 11H9.01M12 11H12.01M15 11H15.01"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <div>
            <h2 id={headingId} className="panel-title">
              AI Chat
            </h2>
            <p className="panel-subtitle">
              Adaptive planning with Gemini &amp; Hindsight
            </p>
          </div>
        </div>

        {messages.length > 1 && (
          <button
            type="button"
            className="ghost-btn"
            onClick={handleClearChat}
            disabled={isThinking}
          >
            New Chat
          </button>
        )}
      </div>

      <div className="chat-log" role="log" aria-label="Conversation history">
        <ul className="chat-messages">
          {messages.map((msg) => {
            const memoryCount = msg.usedMemories?.length || 0;
            const isUser = msg.role === 'user';
            return (
              <li
                key={msg.id}
                className={`chat-bubble chat-bubble--${msg.role}`}
              >
                <div className="chat-bubble__meta">
                  <span className="chat-sender">
                    {!isUser && (
                      <span className="chat-sender-dot" aria-hidden="true" />
                    )}
                    {isUser ? 'You' : 'LifePilot'}
                  </span>
                  {msg.tasksUpdated && (
                    <span className="chat-sync-badge">
                      <span aria-hidden="true">✓</span> Tasks synced
                    </span>
                  )}
                  {msg.memorySaved && (
                    <span className="memory-saved-badge">
                      <span aria-hidden="true">✦</span> Saved to Hindsight
                    </span>
                  )}
                </div>

                <p className="chat-bubble__text">{msg.text}</p>

                {!isUser && memoryCount > 0 && (
                  <details className="memory-disclosure">
                    <summary className="memory-disclosure__summary">
                      <span className="memory-disclosure__spark" aria-hidden="true">
                        ◈
                      </span>
                      Recalled {memoryCount} Hindsight{' '}
                      {memoryCount === 1 ? 'memory' : 'memories'}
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
              </li>
            );
          })}

          {isThinking && (
            <li className="chat-bubble chat-bubble--assistant chat-bubble--thinking">
              <div className="chat-thinking" role="status">
                <span className="typing-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span>LifePilot is thinking…</span>
              </div>
            </li>
          )}
        </ul>
        <div ref={messagesEndRef} />
      </div>

      {!isThinking && (
        <div className="starter-prompts" aria-label="Quick prompts">
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              className="starter-chip"
              onClick={() => submitMessage(item.prompt)}
            >
              <span className="starter-chip__icon" aria-hidden="true">
                ✦
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}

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
          rows={2}
          className="chat-textarea"
          placeholder="Ask LifePilot to plan your day, add a task, or adjust priorities…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isThinking}
          enterKeyHint="send"
        />
        <button
          type="submit"
          className="primary-btn chat-send-btn"
          disabled={isThinking}
        >
          <span>{isThinking ? 'Thinking…' : 'Send'}</span>
          {!isThinking && (
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="btn-icon"
              aria-hidden="true"
            >
              <path
                d="M3.5 10L16.5 3.5L13 16.5L10 11.5L3.5 10Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>
      </form>
    </section>
  );
}

export default ChatPanel;
