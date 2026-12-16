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
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            className="panel-heading-icon"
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
          <h2 id={headingId} className="panel-title">
            Hindsight Memory
          </h2>
          {configured && (
            <span className="memory-count-pill">{memories.length}</span>
          )}
        </div>

        <div className="memory-header-actions">
          <span className="memory-bank-pill" title={bankId}>
            {bankId}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onRefresh}
            disabled={loading}
            aria-label={loading ? 'Syncing memories' : 'Refresh memories'}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              className={`ui-icon ${loading ? 'is-spinning' : ''}`}
              aria-hidden="true"
            >
              <path
                d="M21 12A9 9 0 0 0 6.4 5.6L3 9M3 4V9H8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M3 12A9 9 0 0 0 17.6 18.4L21 15M21 20V15H16"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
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
          <div className="memory-scroll-region">
            {data.warning && (
              <div role="status" className="memory-warning">
                {data.warning}
              </div>
            )}

            <article className="reflection-card">
              <div className="reflection-header">
                <span className="reflection-badge">Synthesis</span>
                <h3 className="memory-card-heading">
                  What LifePilot Has Learned
                </h3>
              </div>
              {reflection ? (
                <p className="reflection-text">{reflection}</p>
              ) : (
                <p className="reflection-empty">
                  No synthesized patterns yet. Share work habits or planning
                  feedback in AI Co-Pilot.
                </p>
              )}
            </article>

            <div className="stored-memories-section">
              <div className="stored-memories-header">
                <h3 className="memory-card-heading">Memory Timeline</h3>
                <span className="memory-timeline-hint">Long-term recall</span>
              </div>

              {memories.length === 0 ? (
                <div className="empty-state empty-state--compact">
                  No memories saved yet. Share preferences or planning feedback
                  in AI Co-Pilot to retain your first memory.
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
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default MemoryInspector;
