import { useId } from 'react';

const memoryDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
});

function formatMemoryDate(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') {
    return null;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate.trim());
  if (dateOnly) {
    return memoryDateFormatter
      .format(
        new Date(
          Number(dateOnly[1]),
          Number(dateOnly[2]) - 1,
          Number(dateOnly[3]),
        ),
      )
      .toUpperCase();
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return memoryDateFormatter.format(parsed).toUpperCase();
}

function getMemoryHeading(memory) {
  if (memory.context && typeof memory.context === 'string') {
    return memory.context;
  }
  if (memory.type && typeof memory.type === 'string') {
    return memory.type.charAt(0).toUpperCase() + memory.type.slice(1);
  }
  return 'Saved Context';
}

function MemoryInspector({ data, loading, error, onRefresh }) {
  const headingId = useId();

  const memories = data?.memories || [];
  const configured = Boolean(data?.configured);
  const reflection = data?.reflection || '';

  return (
    <section className="panel memory-inspector" aria-labelledby={headingId}>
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
              <rect
                x="4.5"
                y="3.5"
                width="15"
                height="17"
                rx="2.5"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M8.5 8.5H15.5M8.5 12H15.5M8.5 15.5H12.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </span>

          <div className="panel-title-stack">
            <h2 id={headingId} className="panel-title">
              Hindsight Memory
            </h2>
            <p className="panel-subtitle">
              Context LifePilot has kept for later.
            </p>
          </div>
        </div>

        <div className="panel-header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onRefresh}
            disabled={loading}
            aria-label={loading ? 'Syncing memories' : 'Refresh memories'}
            title="Refresh memories"
          >
            <svg
              width="15"
              height="15"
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
        </div>
      </div>

      <div className="memory-body">
        <div className="memory-scroll-region">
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

              {!reflection && memories.length === 0 ? (
                <div className="empty-state empty-state--compact">
                  No memories saved yet. Share preferences or planning feedback
                  in Chat to retain your first memory.
                </div>
              ) : (
                <ul className="memory-list">
                  {reflection && (
                    <li className="memory-item">
                      <div className="memory-item__top">
                        <h3 className="memory-item__title">
                          What LifePilot Has Learned
                        </h3>
                        <span className="memory-item__date">SYNTHESIS</span>
                      </div>
                      <p className="memory-item__text">{reflection}</p>
                    </li>
                  )}

                  {memories.map((memory, index) => {
                    const formattedDate = formatMemoryDate(memory.date);
                    return (
                      <li
                        key={memory.id || `mem-${index}`}
                        className="memory-item"
                      >
                        <div className="memory-item__top">
                          <h3 className="memory-item__title">
                            {getMemoryHeading(memory)}
                          </h3>
                          {formattedDate && (
                            <span className="memory-item__date">
                              {formattedDate}
                            </span>
                          )}
                        </div>
                        <p className="memory-item__text">{memory.text}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export default MemoryInspector;
