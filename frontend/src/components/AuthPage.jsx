import { useId, useState } from 'react';
import { login, loginDemo, signup } from '../api/auth';

function CompassMark() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      className="auth-compass"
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
        fill="#4F46E5"
        stroke="#4F46E5"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AuthPage({ health, onRetryHealth, onAuthenticated }) {
  const headingId = useId();
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const isSignUp = mode === 'signup';
  const busy = submitting || demoLoading;

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) {
      return;
    }

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (isSignUp && !trimmedName) {
      setError('Please enter your name.');
      return;
    }
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    if (isSignUp && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const session = isSignUp
        ? await signup({ name: trimmedName, email: trimmedEmail, password })
        : await login({ email: trimmedEmail, password });
      onAuthenticated(session);
    } catch (err) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    if (busy) {
      return;
    }
    setError('');
    setDemoLoading(true);
    try {
      const session = await loginDemo();
      onAuthenticated(session);
    } catch (err) {
      setError(err.message || 'Unable to start demo workspace.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-container">
        <div className="auth-brand">
          <CompassMark />
          <div className="auth-brand__text">
            <span className="auth-brand__eyebrow">PERSONAL PLANNING</span>
            <span className="auth-brand__name">LifePilot</span>
          </div>
        </div>

        <main className="auth-card" aria-labelledby={headingId}>
          <div
            className="auth-mode-toggle"
            role="group"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              className={`auth-mode-btn ${!isSignUp ? 'is-active' : ''}`}
              aria-pressed={!isSignUp}
              onClick={() => switchMode('signin')}
              disabled={busy}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`auth-mode-btn ${isSignUp ? 'is-active' : ''}`}
              aria-pressed={isSignUp}
              onClick={() => switchMode('signup')}
              disabled={busy}
            >
              Create Account
            </button>
          </div>

          <div className="auth-card__header">
            <h1 id={headingId} className="auth-title">
              {isSignUp ? 'Create your workspace' : 'Welcome back'}
            </h1>
            <p className="auth-subtitle">
              {isSignUp
                ? 'Set up a private workspace with isolated tasks and memories.'
                : 'Sign in to pick up your daily plan, tasks, and memories.'}
            </p>
          </div>

          {error && (
            <div role="alert" className="auth-error">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M12 8V12.5M12 16H12.01"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {isSignUp && (
              <div className="auth-field">
                <label htmlFor="auth-name" className="auth-label">
                  Name
                </label>
                <input
                  id="auth-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  className="auth-input"
                  placeholder="Alex Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={busy}
                  required
                  enterKeyHint="next"
                />
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email" className="auth-label">
                Email
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                className="auth-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                required
                enterKeyHint="next"
              />
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password" className="auth-label">
                Password
              </label>
              <div className="auth-password-wrap">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  className="auth-input auth-input--password"
                  placeholder={isSignUp ? 'At least 6 characters' : 'Enter your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  required
                  enterKeyHint="done"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 3L21 21M10.58 10.58A2 2 0 0 0 13.42 13.42M9.88 5.09A9.77 9.77 0 0 1 12 4.86C16.5 4.86 20.27 8.1 21.5 12C20.92 13.84 19.86 15.46 18.45 16.7M6.61 6.61C4.63 7.96 3.19 9.83 2.5 12C3.73 15.9 7.5 19.14 12 19.14C13.92 19.14 15.72 18.55 17.22 17.54"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M2.5 12C3.73 8.1 7.5 4.86 12 4.86C16.5 4.86 20.27 8.1 21.5 12C20.27 15.9 16.5 19.14 12 19.14C7.5 19.14 3.73 15.9 2.5 12Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r="3"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="auth-primary-btn"
              disabled={busy}
            >
              {submitting
                ? isSignUp
                  ? 'Creating account…'
                  : 'Signing in…'
                : isSignUp
                  ? 'Create Account'
                  : 'Sign In'}
            </button>
          </form>

          <div className="auth-divider" aria-hidden="true">
            <span className="auth-divider__line" />
            <span className="auth-divider__text">OR</span>
            <span className="auth-divider__line" />
          </div>

          <button
            type="button"
            className="auth-demo-btn"
            onClick={handleDemoLogin}
            disabled={busy}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              className="ui-icon"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="8"
                r="3.5"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M5 19.5C5.9 16.3 8.7 14.5 12 14.5C15.3 14.5 18.1 16.3 19 19.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span>
              {demoLoading ? 'Preparing Demo Workspace…' : 'Continue with Demo Account'}
            </span>
          </button>
        </main>

        <footer className="auth-footer">
          <span>LifePilot / Isolated per-user workspace</span>
          <div className="footer-status" aria-live="polite">
            {health?.state === 'loading' && (
              <span className="footer-status__pill">
                <progress
                  aria-label="Checking backend connection"
                  className="loading-spinner"
                />
                <span>CONNECTING</span>
              </span>
            )}
            {health?.state === 'connected' && (
              <span className="footer-status__pill footer-status__pill--connected">
                <span className="status-dot" aria-hidden="true" />
                <span>BACKEND LIVE</span>
              </span>
            )}
            {health?.state === 'error' && (
              <span className="footer-status__group">
                <span className="footer-status__pill footer-status__pill--error">
                  <span className="status-dot" aria-hidden="true" />
                  <span>DISCONNECTED</span>
                </span>
                <button
                  type="button"
                  className="retry-btn"
                  onClick={onRetryHealth}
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

export default AuthPage;
