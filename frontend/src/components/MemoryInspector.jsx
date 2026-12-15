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
      new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])),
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
    <section className="memory-inspector" aria-labelledby={headingId}>
      <div className="panel-header">
        <div>
          <div className="memory-title-row">
            <h2 id={headingId} className="panel-title">
              Memory Inspector
            </h2>
            <span className="memory-bank-pill">Hindsight · {bankId}</span>
            {configured && (
              <span className="memory-count-pill">
                {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
              </span>
            )}
          </div>
          <p className="panel-subtitle">
            Long-term patterns and experiences powering adaptive planning
          </p>
        </div>

        <div className="memory-header-actions">
          <button
            type="button"
            className="retry-btn"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh Memories'}
          </button>
          <button
            type="button"
            className="retry-btn"
            aria-expanded={isOpen}
            aria-controls={bodyId}
            onClick={() => setIsOpen((prev) => !prev)}
          >
            {isOpen ? 'Collapse' : 'Expand'}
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

            <div className="memory-grid">
              <article className="reflection-card">
                <h3 className="memory-card-heading">
                  What LifePilot Has Learned About You
                </h3>
                {reflection ? (
                  <p className="reflection-text">{reflection}</p>
                ) : (
                  <p className="reflection-empty">
                    No synthesized patterns yet. Tell LifePilot about your work
                    habits, focus hours, or how long tasks actually take in AI
                    Chat.
                  </p>
                )}
              </article>

              <div className="stored-memories-card">
                <h3 className="memory-card-heading">Stored Memories</h3>
                {memories.length === 0 ? (
                  <div className="empty-state">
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
          </>
        )}
      </div>
    </section>
  );
}

export default MemoryInspector;
