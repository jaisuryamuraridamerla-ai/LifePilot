import { useId, useState } from 'react';

const memoryDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

function formatMemoryDate(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') {
    return null;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate.trim());
  if (dateOnly) {
    return memoryDateFormatter.format(
      new Date(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3]),
      ),
    );
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return memoryDateFormatter.format(parsed);
}

function MemoryInspector({ data, loading, error, onRefresh }) {
  const headingId = useId();
  const bodyId = useId();
  const [isOpen, setIsOpen] = useState(true);

  const memories = data?.memories || [];
  const configured = Boolean(data?.configured);
  const reflection = data?.reflection || '';
  const bankId = data?.bankId || 'lifepilot-default-user';

  return (
    <section
      className="panel memory-inspector"
      aria-labelledby={headingId}
    >
      <div className="panel-header">
        <div className="panel-heading-group">
          <span className="panel-icon panel-icon--violet" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <circle
                cx="12"
                cy="12"
                r="3.2"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <path
                d="M12 3.5V6.5M12 17.5V20.5M3.5 12H6.5M17.5 12H20.5M5.99 5.99L8.11 8.11M15.89 15.89L18.01 18.01M18.01 5.99L15.89 8.11M8.11 15.89L5.99 18.01"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <div>
            <div className="memory-title-row">
              <h2 id={headingId} className="panel-title">
                Memory Inspector
              </h2>
              {configured && (
                <span className="memory-count-pill">
                  {memories.length}
                </span>
              )}
            </div>
            <div className="memory-subtitle-row">
              <span className="memory-bank-pill">Hindsight · {bankId}</span>
            </div>
          </div>
        </div>

        <div className="memory-header-actions">
          <button
            type="button"
            className="ghost-btn"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Syncing…' : 'Refresh'}
          </button>
          <button
            type="button"
            className="ghost-btn memory-collapse-btn"
            aria-expanded={isOpen}
            aria-controls={bodyId}
            onClick={() => setIsOpen((prev) => !prev)}
          >
            {isOpen ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      <div id={bodyId} hidden={!isOpen} className="memory-body">
        {loading && !data && (
          <div className="list-state">
            <progress
              aria-label="Loading Hindsight memories"
              className="loading-spinner"
            />
            <span>Loading memories from Hindsight…</span>
          </div>
        )}

        {error && (
          <div role="alert" className="alert-banner alert-banner--with-action">
            <span>{error}</span>
            <button type="button" className="retry-btn" onClick={onRefresh}>
              Retry
            </button>
          </div>
        )}

        {!error && data && !configured && (
          <div className="memory-notice">
            <strong>Hindsight memory is not connected yet.</strong>{' '}
            {data.message ||
              'Add HINDSIGHT_API_KEY to backend/.env and restart the backend to enable long-term memory recall and reflection.'}
          </div>
        )}

        {!error && data && configured && (
          <>
            {data.warning && (
              <div role="status" className="memory-warning">
                {data.warning}
              </div>
            )}

            <div className="memory-stack">
              <article className="reflection-card">
                <div className="reflection-header">
                  <span className="reflection-badge" aria-hidden="true">
                    ✦ Synthesis
                  </span>
                  <h3 className="memory-card-heading">
                    What LifePilot Has Learned
                  </h3>
                </div>
                {reflection ? (
                  <p className="reflection-text">{reflection}</p>
                ) : (
                  <p className="reflection-empty">
                    No synthesized patterns yet. Share your work habits, focus
                    hours, or estimate feedback in AI Chat.
                  </p>
                )}
              </article>

              <div className="stored-memories-card">
                <div className="stored-memories-header">
                  <h3 className="memory-card-heading">Memory Timeline</h3>
                  <span className="memory-timeline-hint">Long-term recall</span>
                </div>

                {memories.length === 0 ? (
                  <div className="empty-state empty-state--compact">
                    No memories saved yet. Share preferences or planning
                    feedback in AI Chat to retain your first memory.
                  </div>
                ) : (
                  <ul className="memory-list">
                    {memories.map((memory, index) => {
                      const formattedDate = formatMemoryDate(memory.date);
                      return (
                        <li
                          key={memory.id || `mem-${index}`}
                          className="memory-item"
                        >
                          <span className="memory-node" aria-hidden="true" />
                          <div className="memory-item__card">
                            <p className="memory-item__text">{memory.text}</p>
                            <div className="memory-item__meta">
                              <span className="memory-type-tag">
                                {memory.type || 'experience'}
                              </span>
                              {memory.context && (
                                <span className="memory-context-tag">
                                  {memory.context}
                                </span>
                              )}
                              {formattedDate && (
                                <span className="memory-date-tag">
                                  {formattedDate}
                                </span>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export default MemoryInspector;
