const crypto = require('crypto');
const db = require('../db');

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const DEMO_USER_EMAIL = 'demo@lifepilot.app';
const DEMO_USER_NAME = 'Demo User';

class AuthError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

let cachedSecret = null;

function getTokenSecret() {
  const envSecret = (
    process.env.AUTH_SECRET ||
    process.env.SESSION_SECRET ||
    ''
  ).trim();
  if (envSecret) {
    return envSecret;
  }
  if (cachedSecret) {
    return cachedSecret;
  }

  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'auth_token_secret'")
    .get();
  if (row && row.value) {
    cachedSecret = row.value;
    return cachedSecret;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(
    "INSERT OR IGNORE INTO app_meta (key, value) VALUES ('auth_token_secret', ?)",
  ).run(generated);
  const stored = db
    .prepare("SELECT value FROM app_meta WHERE key = 'auth_token_secret'")
    .get();
  cachedSecret = stored?.value || generated;
  return cachedSecret;
}

function normalizeEmail(rawEmail) {
  return typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function createSessionToken(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.id,
    email: user.email,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const signature = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    );
    if (
      !decoded ||
      !Number.isSafeInteger(decoded.sub) ||
      decoded.sub <= 0 ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function sanitizeUser(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    isDemo: Boolean(row.is_demo),
    created_at: row.created_at,
  };
}

function getUserById(userId) {
  const row = db
    .prepare(
      'SELECT id, name, email, is_demo, created_at FROM users WHERE id = ?',
    )
    .get(userId);
  return sanitizeUser(row);
}

function signupUser({ name, email, password }) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = normalizeEmail(email);
  const rawPassword = typeof password === 'string' ? password : '';

  if (!trimmedName) {
    throw new AuthError('Name is required.', 400);
  }
  if (trimmedName.length > 80) {
    throw new AuthError('Name must be 80 characters or fewer.', 400);
  }
  if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
    throw new AuthError('Please enter a valid email address.', 400);
  }
  if (rawPassword.length < 6) {
    throw new AuthError('Password must be at least 6 characters long.', 400);
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(normalizedEmail);
  if (existing) {
    throw new AuthError('An account with this email already exists.', 409);
  }

  const passwordHash = hashPassword(rawPassword);
  const info = db
    .prepare(
      'INSERT INTO users (name, email, password_hash, is_demo) VALUES (?, ?, ?, 0)',
    )
    .run(trimmedName, normalizedEmail, passwordHash);

  const user = getUserById(info.lastInsertRowid);
  const token = createSessionToken(user);
  return { token, user };
}

function loginUser({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const rawPassword = typeof password === 'string' ? password : '';

  if (!normalizedEmail || !rawPassword) {
    throw new AuthError('Email and password are required.', 400);
  }

  const row = db
    .prepare(
      'SELECT id, name, email, password_hash, is_demo, created_at FROM users WHERE email = ?',
    )
    .get(normalizedEmail);

  if (!row || !verifyPassword(rawPassword, row.password_hash)) {
    throw new AuthError('Invalid email or password.', 401);
  }

  const user = sanitizeUser(row);
  const token = createSessionToken(user);
  return { token, user };
}

function seedDemoDataIfEmpty(userId) {
  const todayIso = new Date().toISOString().slice(0, 10);

  const taskCount = db
    .prepare('SELECT COUNT(*) AS count FROM tasks WHERE user_id = ?')
    .get(userId).count;

  if (taskCount === 0) {
    const insertTask = db.prepare(
      `INSERT INTO tasks (user_id, title, description, due_date, priority, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    insertTask.run(
      userId,
      'Review the project brief',
      'Confirm scope and key deliverables before afternoon check-in.',
      todayIso,
      'high',
      'pending',
    );
    insertTask.run(
      userId,
      'Send the weekly update',
      'Keep summary concise: progress, blockers, and next steps.',
      todayIso,
      'medium',
      'pending',
    );
    insertTask.run(
      userId,
      'Organize meeting notes',
      'Archive action items from yesterday.',
      todayIso,
      'low',
      'completed',
    );
  }

  const memoryCount = db
    .prepare('SELECT COUNT(*) AS count FROM memories WHERE user_id = ?')
    .get(userId).count;

  if (memoryCount === 0) {
    const insertMemory = db.prepare(
      `INSERT INTO memories (user_id, text, type, context, date)
       VALUES (?, ?, ?, ?, ?)`,
    );
    insertMemory.run(
      userId,
      'You prefer to keep mornings clear for focused deep work before scheduling meetings.',
      'preference',
      'Deep work in the morning',
      todayIso,
    );
    insertMemory.run(
      userId,
      'Keep weekly updates brief: progress, blockers, and next steps.',
      'habit',
      'Weekly update format',
      todayIso,
    );
    insertMemory.run(
      userId,
      'Adding a 15-minute buffer between back-to-back tasks keeps your daily plan realistic.',
      'experience',
      'Realistic daily pacing',
      todayIso,
    );
  }
}

function getOrCreateDemoUser() {
  let row = db
    .prepare(
      'SELECT id, name, email, is_demo, created_at FROM users WHERE email = ?',
    )
    .get(DEMO_USER_EMAIL);

  if (!row) {
    const demoPasswordHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    const info = db
      .prepare(
        'INSERT INTO users (name, email, password_hash, is_demo) VALUES (?, ?, ?, 1)',
      )
      .run(DEMO_USER_NAME, DEMO_USER_EMAIL, demoPasswordHash);
    row = db
      .prepare(
        'SELECT id, name, email, is_demo, created_at FROM users WHERE id = ?',
      )
      .get(info.lastInsertRowid);
  }

  seedDemoDataIfEmpty(row.id);

  const user = sanitizeUser(row);
  const token = createSessionToken(user);
  return { token, user };
}

module.exports = {
  AuthError,
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  getUserById,
  signupUser,
  loginUser,
  getOrCreateDemoUser,
};
