const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createChatRouter } = require('../routes/chat');

function createInMemoryTaskStore(initial = []) {
  let nextId = 1;
  const rows = initial.map((item) => ({ ...item }));

  return {
    listTasks() {
      return rows.map((r) => ({ ...r }));
    },
    createTask(payload) {
      const title = typeof payload?.title === 'string' ? payload.title.trim() : '';
      if (!title) {
        throw new Error('title is required and must be a non-empty string.');
      }
      const task = {
        id: nextId++,
        title,
        description: (payload.description || '').trim(),
        due_date: payload.due_date || null,
        priority: payload.priority || 'medium',
        status: payload.status || 'pending',
        created_at: new Date().toISOString(),
      };
      rows.unshift(task);
      return { ...task };
    },
    updateTask(rawId, payload) {
      const id = Number(rawId);
      const task = rows.find((r) => r.id === id);
      if (!task) {
        throw new Error('Task not found.');
      }
      Object.assign(task, payload);
      return { ...task };
    },
    deleteTask(rawId) {
      const id = Number(rawId);
      const idx = rows.findIndex((r) => r.id === id);
      if (idx === -1) {
        throw new Error('Task not found.');
      }
      rows.splice(idx, 1);
      return { deleted: true, id };
    },
  };
}

async function postChat(router, body) {
  const app = express();
  app.use(express.json());
  app.use('/api/chat', router);
  app.use((err, req, res, next) => {
    res.status(500).json({ error: err.message });
  });

  const server = app.listen(0);
  try {
    const port = server.address().port;
    const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    return { status: response.status, data };
  } finally {
    server.close();
  }
}

test('normal tool calls + Hindsight recall/retain return expected shape', async () => {
  process.env.GROQ_API_KEY = 'test_groq_key';
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b';

  const taskStore = createInMemoryTaskStore();
  const retained = [];
  let round = 0;

  const router = createChatRouter({
    taskStore,
    recallMemories: async () => ({
      configured: true,
      memories: [{ id: 'm1', type: 'experience', text: 'Morning focus works best.' }],
    }),
    retainMemory: async (note) => {
      retained.push(note);
      return { configured: true, saved: true };
    },
    createGroqClient: () => ({
      chat: {
        completions: {
          create: async (params) => {
            round += 1;
            if (round === 1) {
              assert.equal(params.model, 'openai/gpt-oss-120b');
              assert.match(params.messages[0].content, /Morning focus works best/);
              return {
                choices: [
                  {
                    message: {
                      role: 'assistant',
                      content: '',
                      tool_calls: [
                        {
                          id: 'call_create',
                          type: 'function',
                          function: {
                            name: 'createTask',
                            arguments: JSON.stringify({
                              title: 'Build Groq adapter',
                              priority: 'high',
                              due_date: '2026-12-18',
                            }),
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            }
            if (round === 2) {
              const toolMsg = params.messages.find((m) => m.role === 'tool');
              const parsed = JSON.parse(toolMsg.content);
              assert.equal(parsed.ok, true);
              return {
                choices: [
                  {
                    message: {
                      role: 'assistant',
                      content: '',
                      tool_calls: [
                        {
                          id: 'call_update',
                          type: 'function',
                          function: {
                            name: 'updateTask',
                            arguments: JSON.stringify({ id: 1, status: 'completed' }),
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            }
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: 'Created and completed "Build Groq adapter".',
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });

  const { status, data } = await postChat(router, {
    message: 'I prefer morning focus blocks. Add Build Groq adapter and mark it done.',
    history: [],
  });

  assert.equal(status, 200);
  assert.equal(data.reply, 'Created and completed "Build Groq adapter".');
  assert.equal(data.tasksUpdated, true);
  assert.equal(data.tasks.length, 1);
  assert.equal(data.tasks[0].status, 'completed');
  assert.equal(data.usedMemories.length, 1);
  assert.equal(data.memorySaved, true);
  assert.equal(retained.length, 1);
});

test('malformed tool JSON and missing args return structured error to model for self-correction', async () => {
  process.env.GROQ_API_KEY = 'test_groq_key';
  const taskStore = createInMemoryTaskStore();
  let round = 0;

  const router = createChatRouter({
    taskStore,
    recallMemories: async () => ({ configured: false, memories: [] }),
    retainMemory: async () => ({ configured: false, saved: false }),
    createGroqClient: () => ({
      chat: {
        completions: {
          create: async (params) => {
            round += 1;
            if (round === 1) {
              return {
                choices: [
                  {
                    message: {
                      role: 'assistant',
                      content: '',
                      tool_calls: [
                        {
                          id: 'bad_json_call',
                          type: 'function',
                          function: {
                            name: 'createTask',
                            arguments: '{"title": "Broken',
                          },
                        },
                        {
                          id: 'blank_title_call',
                          type: 'function',
                          function: {
                            name: 'createTask',
                            arguments: '{"title": "   "}',
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            }
            if (round === 2) {
              const toolMsgs = params.messages.filter((m) => m.role === 'tool');
              assert.equal(toolMsgs.length, 2);
              const firstErr = JSON.parse(toolMsgs[0].content);
              const secondErr = JSON.parse(toolMsgs[1].content);
              assert.equal(firstErr.ok, false);
              assert.match(firstErr.error, /Malformed JSON/);
              assert.equal(secondErr.ok, false);
              assert.match(secondErr.error, /title is required/);

              return {
                choices: [
                  {
                    message: {
                      role: 'assistant',
                      content: '',
                      tool_calls: [
                        {
                          id: 'fixed_call',
                          type: 'function',
                          function: {
                            name: 'createTask',
                            arguments: JSON.stringify({ title: 'Recovered task' }),
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            }
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: 'Fixed the arguments and added "Recovered task".',
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });

  const { status, data } = await postChat(router, {
    message: 'Add a task',
  });

  assert.equal(status, 200);
  assert.equal(data.tasksUpdated, true);
  assert.equal(data.tasks[0].title, 'Recovered task');
});

test('tool_use_failed on openai/gpt-oss-120b falls back to qwen/qwen3-32b and plain completion fallback', async () => {
  process.env.GROQ_API_KEY = 'test_groq_key';
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b';

  const seenCalls = [];
  const router1 = createChatRouter({
    taskStore: createInMemoryTaskStore(),
    recallMemories: async () => ({ configured: false, memories: [] }),
    retainMemory: async () => ({ configured: false, saved: false }),
    createGroqClient: () => ({
      chat: {
        completions: {
          create: async (params) => {
            seenCalls.push({ model: params.model, hasTools: Boolean(params.tools) });
            if (params.model === 'openai/gpt-oss-120b') {
              const err = new Error('tool_use_failed');
              err.status = 400;
              err.error = { code: 'tool_use_failed' };
              throw err;
            }
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: '<think>reasoning</think>Recovered on Qwen.',
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });

  const res1 = await postChat(router1, { message: 'Plan today' });
  assert.equal(res1.status, 200);
  assert.equal(res1.data.reply, 'Recovered on Qwen.');
  assert.deepEqual(seenCalls, [
    { model: 'openai/gpt-oss-120b', hasTools: true },
    { model: 'qwen/qwen3-32b', hasTools: true },
  ]);

  // Also test when BOTH primary and fallback fail with tools -> plain completion without tools
  const seenCalls2 = [];
  const router2 = createChatRouter({
    taskStore: createInMemoryTaskStore(),
    recallMemories: async () => ({ configured: false, memories: [] }),
    retainMemory: async () => ({ configured: false, saved: false }),
    createGroqClient: () => ({
      chat: {
        completions: {
          create: async (params) => {
            seenCalls2.push({ model: params.model, hasTools: Boolean(params.tools) });
            if (params.tools) {
              const err = new Error('tool_use_failed');
              err.status = 400;
              err.error = { code: 'tool_use_failed' };
              throw err;
            }
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: 'Plain completion fallback reply.',
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });

  const res2 = await postChat(router2, { message: 'Plan today' });
  assert.equal(res2.status, 200);
  assert.equal(res2.data.reply, 'Plain completion fallback reply.');
  assert.deepEqual(seenCalls2, [
    { model: 'openai/gpt-oss-120b', hasTools: true },
    { model: 'qwen/qwen3-32b', hasTools: true },
    { model: 'qwen/qwen3-32b', hasTools: false },
  ]);
});

test('unconfirmed deleteTask is rejected and does not delete from SQLite store', async () => {
  process.env.GROQ_API_KEY = 'test_groq_key';
  const taskStore = createInMemoryTaskStore([
    { id: 1, title: 'Keep me', status: 'pending', priority: 'medium' },
  ]);
  let round = 0;

  const router = createChatRouter({
    taskStore,
    recallMemories: async () => ({ configured: false, memories: [] }),
    retainMemory: async () => ({ configured: false, saved: false }),
    createGroqClient: () => ({
      chat: {
        completions: {
          create: async (params) => {
            round += 1;
            if (round === 1) {
              return {
                choices: [
                  {
                    message: {
                      role: 'assistant',
                      content: '',
                      tool_calls: [
                        {
                          id: 'del_unconfirmed',
                          type: 'function',
                          function: {
                            name: 'deleteTask',
                            arguments: JSON.stringify({ id: 1, confirmed: false }),
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            }
            const toolMsg = params.messages.find((m) => m.role === 'tool');
            const errPayload = JSON.parse(toolMsg.content);
            assert.equal(errPayload.ok, false);
            assert.match(errPayload.error, /Confirmation required/);
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: 'Please confirm if you want me to delete "Keep me" (ID 1).',
                  },
                },
              ],
            };
          },
        },
      },
    }),
  });

  const { status, data } = await postChat(router, { message: 'Delete task 1' });
  assert.equal(status, 200);
  assert.equal(data.tasksUpdated, false);
  assert.equal(taskStore.listTasks().length, 1);
  assert.match(data.reply, /confirm/i);
});

test('blank message returns 400 and placeholder GROQ_API_KEY returns 503', async () => {
  const router = createChatRouter();
  const blank = await postChat(router, { message: '   ' });
  assert.equal(blank.status, 400);

  process.env.GROQ_API_KEY = 'your_groq_api_key_here';
  const missing = await postChat(router, { message: 'Hello' });
  assert.equal(missing.status, 503);
  assert.match(missing.data.error, /GROQ_API_KEY/);
});
