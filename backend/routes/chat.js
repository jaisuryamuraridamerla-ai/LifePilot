const express = require('express');
const { GoogleGenAI } = require('@google/genai');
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

const router = express.Router();

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
const MAX_TOOL_ROUNDS = 5;
const PLACEHOLDER_KEY = 'your_gemini_api_key_here';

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
  {
    type: 'function',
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
  {
    type: 'function',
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

function buildConversationSteps(history, message) {
  const steps = [];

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
        steps.push({
          type: 'user_input',
          content: [{ type: 'text', text }],
        });
      } else if (entry.role === 'assistant' || entry.role === 'model') {
        steps.push({
          type: 'model_output',
          content: [{ type: 'text', text }],
        });
      }
    }
  }

  steps.push({
    type: 'user_input',
    content: [{ type: 'text', text: message }],
  });

  return steps;
}

function executeToolCall(name, args = {}) {
  try {
    if (name === 'createTask') {
      const task = createTask(args);
      return {
        ok: true,
        mutated: true,
        result: { status: 'created', task },
      };
    }

    if (name === 'updateTask') {
      const { id, ...updates } = args;
      const task = updateTask(id, updates);
      return {
        ok: true,
        mutated: true,
        result: { status: 'updated', task },
      };
    }

    if (name === 'deleteTask') {
      if (args.confirmed !== true) {
        return {
          ok: false,
          mutated: false,
          result: {
            error:
              'Confirmation required: ask the user to confirm deleting this task before calling deleteTask with confirmed=true.',
          },
        };
      }
      const deleted = deleteTask(args.id);
      return {
        ok: true,
        mutated: true,
        result: { status: 'deleted', ...deleted },
      };
    }

    return {
      ok: false,
      mutated: false,
      result: { error: `Unknown tool: ${name}` },
    };
  } catch (err) {
    return {
      ok: false,
      mutated: false,
      result: { error: err.message || 'Tool execution failed.' },
    };
  }
}

function extractReplyText(interaction) {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const parts = [];
  for (const step of interaction?.steps || []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const item of step.content) {
        if (item?.type === 'text' && typeof item.text === 'string') {
          parts.push(item.text);
        }
      }
    }
  }
  return parts.join('\n').trim();
}

router.post('/', async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (!message) {
      return res.status(400).json({ error: 'message is required.' });
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === PLACEHOLDER_KEY) {
      return res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in backend/.env. Paste your Gemini API key into backend/.env and restart the backend.',
      });
    }

    const recallResult = await recallMemories(message);
    const usedMemories = recallResult.memories || [];

    const ai = new GoogleGenAI({ apiKey });
    const steps = buildConversationSteps(body.history, message);
    let tasksUpdated = false;
    let reply = '';

    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const currentTasks = listTasks();
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: steps,
        system_instruction: buildSystemInstruction(currentTasks, usedMemories),
        tools: TASK_TOOLS,
      });

      const returnedSteps = Array.isArray(interaction.steps) ? interaction.steps : [];
      steps.push(...returnedSteps);

      const functionCalls = returnedSteps.filter(
        (step) => step.type === 'function_call',
      );

      if (functionCalls.length === 0) {
        reply = extractReplyText(interaction);
        break;
      }

      for (const call of functionCalls) {
        const outcome = executeToolCall(call.name, call.arguments);
        if (outcome.mutated) {
          tasksUpdated = true;
        }
        steps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          is_error: !outcome.ok,
          result: JSON.stringify(outcome.result),
        });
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
      const retainResult = await retainMemory(retainableNote, {
        context: 'User planning preference, habit, or feedback',
      });
      memorySaved = Boolean(retainResult.saved);
    }

    const payload = {
      reply,
      tasksUpdated,
      usedMemories,
      memorySaved,
    };
    if (tasksUpdated) {
      payload.tasks = listTasks();
    }

    return res.json(payload);
  } catch (err) {
    if (err?.status === 401 || err?.status === 403) {
      return res.status(502).json({
        error: 'Gemini API authentication failed. Please verify GEMINI_API_KEY in backend/.env.',
      });
    }
    return next(err);
  }
});

module.exports = router;
