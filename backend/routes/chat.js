const express = require('express');
const Groq = require('groq-sdk');
const db = require('../db');
const {
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} = require('../services/taskService');
const {
  recallMemories,
  retainMemory,
} = require('../services/hindsightService');

const DEFAULT_PRIMARY_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_FALLBACK_MODEL = 'qwen/qwen3-32b';
const MAX_TOOL_ROUNDS = 5;
const PLACEHOLDER_KEY = 'your_groq_api_key_here';

const MEMORY_SIGNAL_PATTERNS = [
  /\b(prefer|preference|usually|always|never|tend to|habit|routine)\b/i,
  /\b(focus|productive|energy|tired|exhausted|burnout|overwhelmed|distracted)\b/i,
  /\b(morning|afternoon|evening|night|late|early|hours?|mins?|minutes?)\b/i,
  /\b(underestimat|overestimat|took longer|too long|too much|too many|unrealistic|realistic|buffer|pace)\b/i,
  /\b(missed|behind|didn't finish|couldn't finish|finished early|on time|ran out of time|struggl)\b/i,
  /\b(remember|keep in mind|note that|from now on|next time|for future|learned that)\b/i,
];

const TASK_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'createTask',
      description:
        'Create a new task in the user SQLite task list. Only call when you have at least a clear task title.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Concise, actionable task title.',
          },
          description: {
            type: 'string',
            description: 'Optional notes, time estimate, or sub-steps.',
          },
          due_date: {
            type: 'string',
            description: 'Optional due date in YYYY-MM-DD format.',
          },
          priority: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
            description: 'Task priority level.',
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'updateTask',
      description:
        'Update an existing task by its numeric ID (e.g., mark completed/pending, change due_date, priority, title, or description).',
      parameters: {
        type: 'object',
        properties: {
          id: {
            type: 'integer',
            description: 'The numeric ID of the existing task to update.',
          },
          title: {
            type: 'string',
            description: 'Updated task title.',
          },
          description: {
            type: 'string',
            description: 'Updated task description or notes.',
          },
          due_date: {
            type: ['string', 'null'],
            description: 'Updated due date (YYYY-MM-DD) or null to clear.',
          },
          priority: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
            description: 'Updated priority.',
          },
          status: {
            type: 'string',
            enum: ['pending', 'completed'],
            description: 'Updated completion status.',
          },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'deleteTask',
      description:
        'Delete an existing task by its numeric ID. IMPORTANT: Never call this without asking the user to confirm first and receiving their explicit confirmation.',
      parameters: {
        type: 'object',
        properties: {
          id: {
            type: 'integer',
            description: 'The numeric ID of the task to delete.',
          },
          confirmed: {
            type: 'boolean',
            description:
              'Must be true only after the user has explicitly confirmed deleting this specific task.',
          },
        },
        required: ['id', 'confirmed'],
      },
    },
  },
];

function extractRetainableNote(message) {
  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (trimmed.length < 15) {
    return null;
  }

  const matched = MEMORY_SIGNAL_PATTERNS.some((pattern) =>
    pattern.test(trimmed),
  );
  if (!matched) {
    return null;
  }

  const date = new Date().toISOString().slice(0, 10);
  return `User planning context (${date}): ${trimmed}`;
}

function buildSystemInstruction(tasks, recalledMemories = []) {
  const today = new Date().toISOString().slice(0, 10);
  const taskContext =
    tasks.length === 0
      ? 'The user currently has no tasks in their task list.'
      : JSON.stringify(tasks, null, 2);

  const memoryContext =
    recalledMemories.length === 0
      ? 'No relevant past Hindsight memories were retrieved for this turn.'
      : recalledMemories
          .map((m, idx) => `${idx + 1}. [${m.type}] ${m.text}`)
          .join('\n');

  return [
    'You are LifePilot ("Learn from yesterday. Plan better for tomorrow."), a practical, calm, and realistic personal AI planning assistant.',
    `Today's date is ${today}.`,
    'Guidelines:',
    '- Help the user organize their tasks, deadlines, and daily workload with realistic time and effort expectations (warn against overloading a single day and suggest sensible priorities or buffer time).',
    '- Use the recalled Hindsight memories below to personalize your planning advice (for example, adjusting estimates, spacing tasks, or respecting preferred focus hours). Mention relevant past lessons naturally when they help.',
    '- Ask brief clarifying questions whenever important details are missing or ambiguous (for example, missing deadline, unclear scope, or which task they mean) instead of guessing wildly.',
    '- Use createTask and updateTask when the user clearly wants to add, edit, reschedule, or mark tasks complete/pending.',
    '- NEVER delete any task without asking the user for explicit confirmation first (naming the task title and ID). Only call deleteTask with confirmed=true after the user confirms.',
    '- Ground all advice in the actual tasks and memories below; never invent task IDs.',
    '',
    'Recalled long-term memories (Hindsight):',
    memoryContext,
    '',
    'Current tasks in SQLite:',
    taskContext,
  ].join('\n');
}

function buildMessages(history, message, tasks, recalledMemories) {
  const messages = [
    {
      role: 'system',
      content: buildSystemInstruction(tasks, recalledMemories),
    },
  ];

  if (Array.isArray(history)) {
    for (const entry of history.slice(-20)) {
      if (!entry || typeof entry !== 'object') {
        continue;
      }
      const text =
        typeof entry.text === 'string'
          ? entry.text.trim()
          : typeof entry.content === 'string'
            ? entry.content.trim()
            : '';
      if (!text) {
        continue;
      }
      if (entry.role === 'user') {
        messages.push({ role: 'user', content: text });
      } else if (entry.role === 'assistant' || entry.role === 'model') {
        messages.push({ role: 'assistant', content: text });
      }
    }
  }

  messages.push({ role: 'user', content: message });
  return messages;
}

function parseToolArguments(rawArguments) {
  if (rawArguments && typeof rawArguments === 'object' && !Array.isArray(rawArguments)) {
    return { ok: true, args: rawArguments };
  }
  if (typeof rawArguments !== 'string') {
    return {
      ok: false,
      error: 'Tool arguments must be a JSON object string.',
    };
  }
  const trimmed = rawArguments.trim();
  if (!trimmed) {
    return { ok: true, args: {} };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        error: 'Tool arguments must decode to a JSON object.',
      };
    }
    return { ok: true, args: parsed };
  } catch (err) {
    return {
      ok: false,
      error: `Malformed JSON tool arguments: ${err.message}`,
    };
  }
}

function createScopedTaskStore(userId) {
  return {
    listTasks: () => listTasks(userId),
    createTask: (payload) => createTask(payload, userId),
    updateTask: (id, payload) => updateTask(id, payload, userId),
    deleteTask: (id) => deleteTask(id, userId),
  };
}

const defaultTaskStore = {
  listTasks,
  createTask,
  updateTask,
  deleteTask,
};

function executeToolCall(name, rawArguments, taskStore = defaultTaskStore) {
  const parsed = parseToolArguments(rawArguments);
  if (!parsed.ok) {
    return {
      ok: false,
      mutated: false,
      result: {
        ok: false,
        error: parsed.error,
        hint: 'Retry with a valid JSON object matching the tool parameter schema.',
      },
    };
  }

  const args = parsed.args;

  try {
    if (name === 'createTask') {
      if (typeof args.title !== 'string' || args.title.trim().length === 0) {
        return {
          ok: false,
          mutated: false,
          result: {
            ok: false,
            error: 'title is required and must be a non-empty string.',
            hint: 'Provide a non-empty title or ask the user what the task should be named.',
          },
        };
      }
      const task = taskStore.createTask(args);
      return {
        ok: true,
        mutated: true,
        result: { ok: true, status: 'created', task },
      };
    }

    if (name === 'updateTask') {
      if (args.id === undefined || args.id === null) {
        return {
          ok: false,
          mutated: false,
          result: {
            ok: false,
            error: 'id is required to update a task.',
            hint: 'Use the numeric id from the current tasks list.',
          },
        };
      }
      const { id, ...updates } = args;
      const task = taskStore.updateTask(id, updates);
      return {
        ok: true,
        mutated: true,
        result: { ok: true, status: 'updated', task },
      };
    }

    if (name === 'deleteTask') {
      if (args.id === undefined || args.id === null) {
        return {
          ok: false,
          mutated: false,
          result: {
            ok: false,
            error: 'id is required to delete a task.',
          },
        };
      }
      if (args.confirmed !== true) {
        return {
          ok: false,
          mutated: false,
          result: {
            ok: false,
            error:
              'Confirmation required: ask the user to confirm deleting this task (naming its title and id) before calling deleteTask with confirmed=true.',
          },
        };
      }
      const deleted = taskStore.deleteTask(args.id);
      return {
        ok: true,
        mutated: true,
        result: { ok: true, status: 'deleted', ...deleted },
      };
    }

    return {
      ok: false,
      mutated: false,
      result: {
        ok: false,
        error: `Unknown tool: ${name}`,
        hint: 'Available tools are createTask, updateTask, and deleteTask.',
      },
    };
  } catch (err) {
    return {
      ok: false,
      mutated: false,
      result: {
        ok: false,
        error: err.message || 'Tool execution failed.',
        hint: 'Check the argument values and task ID against the current task list.',
      },
    };
  }
}

function isAuthError(err) {
  return err?.status === 401 || err?.status === 403;
}

function isRecoverableGroqError(err) {
  if (!err || isAuthError(err)) {
    return false;
  }
  const code = err?.error?.code || err?.code || '';
  const msg = err?.message || '';
  if (code === 'tool_use_failed' || /tool_use_failed/i.test(msg)) {
    return true;
  }
  const status = err?.status;
  return status === 400 || status === 429 || (typeof status === 'number' && status >= 500);
}

function stripThinkTags(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

async function createCompletionWithRecovery(
  groq,
  { messages, model, fallbackModel, useTools = true },
) {
  const buildParams = (targetModel, includeTools) => ({
    model: targetModel,
    messages,
    ...(includeTools ? { tools: TASK_TOOLS, tool_choice: 'auto' } : {}),
  });

  try {
    const completion = await groq.chat.completions.create(
      buildParams(model, useTools),
    );
    return { completion, activeModel: model, toolsDisabled: !useTools };
  } catch (primaryErr) {
    if (!isRecoverableGroqError(primaryErr)) {
      throw primaryErr;
    }

    console.warn(
      `Groq completion failed on ${model} (${primaryErr?.error?.code || primaryErr?.status || primaryErr.message}); attempting fallback.`,
    );

    if (useTools && fallbackModel && model !== fallbackModel) {
      try {
        const completion = await groq.chat.completions.create(
          buildParams(fallbackModel, true),
        );
        return { completion, activeModel: fallbackModel, toolsDisabled: false };
      } catch (fallbackErr) {
        if (!isRecoverableGroqError(fallbackErr)) {
          throw fallbackErr;
        }
        console.warn(
          `Groq tool calling fallback ${fallbackModel} also failed; falling back to plain completion without tools.`,
        );
      }
    }

    const plainModel = fallbackModel || model;
    const completion = await groq.chat.completions.create(
      buildParams(plainModel, false),
    );
    return { completion, activeModel: plainModel, toolsDisabled: true };
  }
}

function persistChatMessage({
  userId,
  role,
  text,
  tasksUpdated = false,
  memorySaved = false,
  usedMemories = [],
}) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return;
  }
  db.prepare(
    `INSERT INTO chat_messages (user_id, role, text, tasks_updated, memory_saved, used_memories_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    role,
    text,
    tasksUpdated ? 1 : 0,
    memorySaved ? 1 : 0,
    JSON.stringify(Array.isArray(usedMemories) ? usedMemories : []),
  );
}

function listUserChatMessages(userId) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return [];
  }
  const rows = db
    .prepare(
      `SELECT id, role, text, tasks_updated, memory_saved, used_memories_json, created_at
       FROM chat_messages
       WHERE user_id = ?
       ORDER BY id ASC
       LIMIT 100`,
    )
    .all(userId);

  return rows.map((row) => {
    let usedMemories = [];
    try {
      const parsed = JSON.parse(row.used_memories_json || '[]');
      if (Array.isArray(parsed)) {
        usedMemories = parsed;
      }
    } catch {
      usedMemories = [];
    }
    return {
      id: `db-${row.id}`,
      role: row.role,
      text: row.text,
      tasksUpdated: Boolean(row.tasks_updated),
      memorySaved: Boolean(row.memory_saved),
      usedMemories,
      createdAt: row.created_at,
    };
  });
}

function clearUserChatMessages(userId) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return;
  }
  db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(userId);
}

function createChatRouter(deps = {}) {
  const router = express.Router();
  const createGroqClient =
    deps.createGroqClient || ((apiKey) => new Groq({ apiKey }));
  const recall = deps.recallMemories || recallMemories;
  const retain = deps.retainMemory || retainMemory;
  const injectedTaskStore = deps.taskStore || null;

  router.get('/history', (req, res) => {
    const messages = listUserChatMessages(req.userId);
    res.json({ messages });
  });

  router.delete('/history', (req, res) => {
    clearUserChatMessages(req.userId);
    res.json({ cleared: true });
  });

  router.post('/', async (req, res, next) => {
    try {
      const userId = req.userId ?? null;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const message = typeof body.message === 'string' ? body.message.trim() : '';

      if (!message) {
        return res.status(400).json({ error: 'message is required.' });
      }

      const apiKey = (process.env.GROQ_API_KEY || '').trim();
      if (!apiKey || apiKey === PLACEHOLDER_KEY) {
        return res.status(503).json({
          error:
            'GROQ_API_KEY is not configured in backend/.env. Paste your Groq API key into backend/.env and restart the backend.',
        });
      }

      const taskStore =
        injectedTaskStore ||
        (userId ? createScopedTaskStore(userId) : defaultTaskStore);

      const primaryModel = (
        process.env.GROQ_MODEL || DEFAULT_PRIMARY_MODEL
      ).trim();
      const fallbackModel = (
        process.env.GROQ_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL
      ).trim();

      const recallResult = await recall(message, { userId });
      const usedMemories = recallResult.memories || [];

      const groq = createGroqClient(apiKey);
      const messages = buildMessages(
        body.history,
        message,
        taskStore.listTasks(),
        usedMemories,
      );

      let activeModel = primaryModel;
      let useTools = true;
      let tasksUpdated = false;
      let reply = '';

      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        messages[0].content = buildSystemInstruction(
          taskStore.listTasks(),
          usedMemories,
        );

        const recovery = await createCompletionWithRecovery(groq, {
          messages,
          model: activeModel,
          fallbackModel,
          useTools,
        });

        activeModel = recovery.activeModel;
        if (recovery.toolsDisabled) {
          useTools = false;
        }

        const assistantMessage = recovery.completion?.choices?.[0]?.message;
        const toolCalls = Array.isArray(assistantMessage?.tool_calls)
          ? assistantMessage.tool_calls
          : [];

        if (toolCalls.length === 0 || !useTools) {
          reply = stripThinkTags(assistantMessage?.content || '');
          break;
        }

        messages.push({
          role: 'assistant',
          content: assistantMessage.content || '',
          tool_calls: toolCalls,
        });

        for (const call of toolCalls) {
          const fnName = call?.function?.name || '';
          const fnArgs = call?.function?.arguments;
          const outcome = executeToolCall(fnName, fnArgs, taskStore);
          if (outcome.mutated) {
            tasksUpdated = true;
          }
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(outcome.result),
          });
        }
      }

      if (!reply) {
        try {
          messages[0].content = buildSystemInstruction(
            taskStore.listTasks(),
            usedMemories,
          );
          const finalResp = await groq.chat.completions.create({
            model: activeModel,
            messages,
          });
          reply = stripThinkTags(finalResp?.choices?.[0]?.message?.content || '');
        } catch (finalErr) {
          if (isAuthError(finalErr)) {
            throw finalErr;
          }
        }
      }

      if (!reply) {
        reply = tasksUpdated
          ? 'I updated your tasks. Let me know what you would like to plan next!'
          : 'I could not generate a response right now. Please try asking again.';
      }

      let memorySaved = false;
      const retainableNote = extractRetainableNote(message);
      if (retainableNote) {
        const retainResult = await retain(retainableNote, {
          userId,
          context: 'User planning preference, habit, or feedback',
        });
        memorySaved = Boolean(retainResult.saved);
      }

      if (userId) {
        persistChatMessage({
          userId,
          role: 'user',
          text: message,
        });
        persistChatMessage({
          userId,
          role: 'assistant',
          text: reply,
          tasksUpdated,
          memorySaved,
          usedMemories,
        });
      }

      const payload = {
        reply,
        tasksUpdated,
        usedMemories,
        memorySaved,
      };
      if (tasksUpdated) {
        payload.tasks = taskStore.listTasks();
      }

      return res.json(payload);
    } catch (err) {
      if (isAuthError(err)) {
        return res.status(502).json({
          error:
            'Groq API authentication failed. Please verify GROQ_API_KEY in backend/.env.',
        });
      }
      return next(err);
    }
  });

  return router;
}

const defaultRouter = createChatRouter();
defaultRouter.createChatRouter = createChatRouter;
defaultRouter.parseToolArguments = parseToolArguments;
defaultRouter.executeToolCall = executeToolCall;

module.exports = defaultRouter;
