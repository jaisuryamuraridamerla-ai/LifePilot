const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifepilot-auth-test-'));
process.env.LIFEPILOT_DB_PATH = path.join(tempDir, 'test.db');
process.env.AUTH_SECRET = 'test-auth-secret-key-for-unit-tests';

const { createApp } = require('../server');
process.env.HINDSIGHT_API_KEY = '';
const db = require('../db');

async function startServer() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const port = server.address().port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function api(baseUrl, route, options = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json();
  return { status: response.status, data };
}

test('health stays public while protected routes reject missing/invalid bearer tokens with 401', async () => {
  const srv = await startServer();
  try {
    const health = await api(srv.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const noTokenTasks = await api(srv.baseUrl, '/api/tasks');
    assert.equal(noTokenTasks.status, 401);

    const badTokenMemories = await api(srv.baseUrl, '/api/memories', {
      token: 'invalid.token.value',
    });
    assert.equal(badTokenMemories.status, 401);

    const noTokenChat = await api(srv.baseUrl, '/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Hello' }),
    });
    assert.equal(noTokenChat.status, 401);

    const unknownRoute = await api(srv.baseUrl, '/api/nonexistent');
    assert.equal(unknownRoute.status, 404);
  } finally {
    await srv.close();
  }
});

test('signup, login, demo seeding, and strict per-user task & memory isolation', async () => {
  const srv = await startServer();
  try {
    // User A signup
    const signupA = await api(srv.baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'password123',
      }),
    });
    assert.equal(signupA.status, 201);
    assert.ok(signupA.data.token);
    assert.equal(signupA.data.user.email, 'alice@example.com');

    // Duplicate email rejected
    const dupA = await api(srv.baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alice Two',
        email: 'ALICE@example.com',
        password: 'password123',
      }),
    });
    assert.equal(dupA.status, 409);

    // Wrong password rejected
    const badLogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'wrong-password',
      }),
    });
    assert.equal(badLogin.status, 401);

    // Valid login
    const loginA = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'password123',
      }),
    });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.data.token;

    // User B signup
    const signupB = await api(srv.baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'password456',
      }),
    });
    assert.equal(signupB.status, 201);
    const tokenB = signupB.data.token;

    // User A creates a task
    const createdA = await api(srv.baseUrl, '/api/tasks', {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({ title: 'Alice Private Task', priority: 'high' }),
    });
    assert.equal(createdA.status, 201);
    const taskAId = createdA.data.task.id;

    // User B cannot see, update, or delete User A's task
    const listB = await api(srv.baseUrl, '/api/tasks', { token: tokenB });
    assert.equal(listB.status, 200);
    assert.equal(listB.data.tasks.length, 0);

    const patchB = await api(srv.baseUrl, `/api/tasks/${taskAId}`, {
      method: 'PATCH',
      token: tokenB,
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(patchB.status, 404);

    const deleteB = await api(srv.baseUrl, `/api/tasks/${taskAId}`, {
      method: 'DELETE',
      token: tokenB,
    });
    assert.equal(deleteB.status, 404);

    // Demo login seeds starter tasks & memories
    const demoRes = await api(srv.baseUrl, '/api/auth/demo', {
      method: 'POST',
    });
    assert.equal(demoRes.status, 200);
    assert.ok(demoRes.data.token);
    assert.equal(demoRes.data.user.isDemo, true);

    const demoTasks = await api(srv.baseUrl, '/api/tasks', {
      token: demoRes.data.token,
    });
    assert.equal(demoTasks.status, 200);
    assert.equal(demoTasks.data.tasks.length, 3);

    const demoMemories = await api(srv.baseUrl, '/api/memories', {
      token: demoRes.data.token,
    });
    assert.equal(demoMemories.status, 200);
    assert.equal(demoMemories.data.memories.length, 3);

    // User A sees only Alice's 1 task and 0 memories (strictly isolated from Demo User)
    const listA = await api(srv.baseUrl, '/api/tasks', { token: tokenA });
    assert.equal(listA.data.tasks.length, 1);
    assert.equal(listA.data.tasks[0].title, 'Alice Private Task');

    const memA = await api(srv.baseUrl, '/api/memories', { token: tokenA });
    assert.equal(memA.data.memories.length, 0);
  } finally {
    await srv.close();
  }
});

test.after(() => {
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});
