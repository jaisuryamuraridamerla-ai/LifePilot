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

const STARTER_PROMPTS = [
  'Look at my tasks and help me plan a realistic schedule for today.',
  'Add a high-priority task to finish my hackathon pitch deck by tomorrow.',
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

  const showStarterPrompts = messages.length === 1 && !isThinking;

  return (
    <section className="chat-panel" aria-labelledby={headingId}>
      <div className="visually-hidden" aria-live="polite">
        {liveStatus}
      </div>

      <div className="panel-header">
        <div>
          <h2 id={headingId} className="panel-title">
            AI Chat
          </h2>
          <p className="panel-subtitle">
            Plan realistically &amp; manage tasks with Gemini
          </p>
        </div>

        {messages.length > 1 && (
          <button
            type="button"
            className="retry-btn"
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
            return (
              <li
                key={msg.id}
                className={`chat-bubble chat-bubble--${msg.role}`}
              >
                <div className="chat-bubble__meta">
                  <span className="chat-sender">
                    {msg.role === 'user' ? 'You' : 'LifePilot'}
                  </span>
                  {msg.tasksUpdated && (
                    <span className="chat-sync-badge">Tasks updated</span>
                  )}
                  {msg.memorySaved && (
                    <span className="memory-saved-badge">
                      New experience saved to Hindsight
                    </span>
                  )}
                </div>

                <p className="chat-bubble__text">{msg.text}</p>

                {msg.role === 'assistant' && memoryCount > 0 && (
                  <details className="memory-disclosure">
                    <summary className="memory-disclosure__summary">
                      Used {memoryCount} past{' '}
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
              <div className="chat-thinking">
                <progress
                  aria-label="LifePilot is thinking"
                  className="loading-spinner"
                />
                <span>LifePilot is thinking…</span>
              </div>
            </li>
          )}
        </ul>
        <div ref={messagesEndRef} />
      </div>

      {showStarterPrompts && (
        <div className="starter-prompts" aria-label="Suggested prompts">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="starter-chip"
              onClick={() => submitMessage(prompt)}
            >
              {prompt}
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
          placeholder="Ask LifePilot to plan your day, add a task, or adjust deadlines…"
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
          {isThinking ? 'Thinking…' : 'Send'}
        </button>
      </form>
    </section>
  );
}

export default ChatPanel;
