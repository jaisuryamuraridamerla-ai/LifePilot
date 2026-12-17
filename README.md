# LifePilot

LifePilot is a personal planning workspace that combines natural-language chat, task management, and persistent long-term memory powered by Hindsight. It retains user habits, scheduling preferences, and planning feedback across sessions so daily task planning adapts to how each user actually works.

Live application: [https://lifepilot-teal.vercel.app](https://lifepilot-teal.vercel.app)

## The Problem and How It Works

### Before: Stateless Chat
Standard chat interfaces start every session without personal context. Users repeatedly restate when they do focused work, how long tasks typically take, or which scheduling patterns cause overload, while tasks and conversational advice remain disconnected.

### After: Persistent Per-User Memory with Hindsight
LifePilot isolates data per user account and runs a retain/recall/reflect loop around every planning interaction:

1. **Recall (`recallMemories`)**: On each `POST /api/chat` request, the backend queries the user's Hindsight memory bank (`${HINDSIGHT_BANK_ID}-u${userId}`) and merges results with local SQLite `memories`, injecting them into the system prompt alongside the user's current SQLite `tasks`.
2. **Tool Execution**: The language model can inspect current tasks and invoke `createTask`, `updateTask`, or `deleteTask` (which requires explicit user confirmation with `confirmed: true`) over up to five tool rounds.
3. **Retain (`retainMemory`)**: When a user message contains planning signals (such as preferences, energy/focus notes, estimation feedback, or routines matched by `MEMORY_SIGNAL_PATTERNS`), LifePilot persists the note to SQLite and sends it to Hindsight for long-term retention.
4. **Reflect (`reflectMemories`)**: `GET /api/memories` fetches stored experiences, recalled entries, and a synthesized Hindsight reflection summarizing the user's work habits and planning patterns.

If `HINDSIGHT_API_KEY` is omitted or the remote Hindsight API is unavailable, LifePilot gracefully falls back to the local SQLite `memories` table without blocking chat or task operations.

## Architecture

```mermaid
flowchart LR
    Browser["React + Vite Frontend (Vercel)"] -->|"HTTPS / JSON + Bearer Token (VITE_API_URL)"| API["Express 5 API (Render)"]
    API -->|"better-sqlite3"| SQLite["SQLite (lifepilot.db): users, tasks, memories, chat_messages, app_meta"]
    API -->|"groq-sdk (tool calling)"| Groq["Groq LLM (openai/gpt-oss-120b, fallback qwen/qwen3-32b)"]
    API -->|"@vectorize-io/hindsight-client (retain / recall / reflect)"| Hindsight["Hindsight Memory API (per-user bankId)"]
```

## Core Features

- **Conversational Planning with Tool Calling**: Natural-language chat (`POST /api/chat`) powered by Groq (`openai/gpt-oss-120b` primary, automatic fallback to `qwen/qwen3-32b` and plain completion on recoverable tool errors). Creates, updates, and deletes tasks directly in SQLite, enforcing explicit confirmation before task deletion.
- **Synchronized Task Management**: Full CRUD task list (`GET/POST/PATCH/DELETE /api/tasks`) supporting `title`, `description`, `due_date`, `priority` (`low`, `medium`, `high`), and `status` (`pending`, `completed`), with overdue indicators and instant UI sync when chat tools modify tasks.
- **Hindsight Memory Inspector**: Dedicated panel (`GET /api/memories`) showing synthesized planning reflections (`reflect()`) and stored/recalled memory entries, alongside per-message memory disclosures and save/sync indicators inside the chat log.
- **Per-User Authentication and Isolation**: Account signup, login, and 7-day HMAC-SHA256 signed bearer tokens implemented with built-in Node `crypto` (`scryptSync` salted password hashing and `timingSafeEqual` verification). Every task, memory, Hindsight bank ID, and chat history row is scoped by `user_id`.
- **One-Click Demo Account**: `POST /api/auth/demo` provisions and signs into `demo@lifepilot.app`, seeding three starter tasks and three starter memories when empty.
- **Light-Mode Bento Workspace**: Three-panel workspace layout (`ChatPanel`, `TaskManager`, `MemoryInspector`) with persisted chat history (`GET/DELETE /api/chat/history`) and live `/api/health` status monitoring.

## Tech Stack

### Frontend (`frontend/package.json`)
- **UI**: `react` (`^19.3.1`), `react-dom` (`^19.3.1`)
- **Build & Tooling**: `vite` (`^8.4.3`), `@vitejs/plugin-react` (`^6.3.1`), `oxlint` (`^1.97.0`)

### Backend (`backend/package.json`)
- **Server & Middleware**: `express` (`^5.3.0`), `cors` (`^2.8.6`), `dotenv` (`^18.0.10`)
- **Database**: `better-sqlite3` (`^13.2.0`) with WAL mode and foreign keys enabled
- **LLM & Memory Clients**: `groq-sdk` (`^1.6.0`), `@vectorize-io/hindsight-client` (`^1.3.2`), `@google/genai` (`^3.9.0` declared in dependencies; active chat completions route through `groq-sdk`)
- **Auth & Testing**: Built-in Node.js `crypto` and `node:test`

## API Reference

All protected routes require an `Authorization: Bearer <token>` header issued by `/api/auth/signup`, `/api/auth/login`, or `/api/auth/demo`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Verify backend connectivity (`{ status: "ok", message }`) |
| `POST` | `/api/auth/signup` | Public | Create a user account (`name`, `email`, `password`) and return token |
| `POST` | `/api/auth/login` | Public | Authenticate with email and password and return token |
| `POST` | `/api/auth/demo` | Public | Sign into `demo@lifepilot.app` and seed starter data if empty |
| `GET` | `/api/auth/me` | Bearer | Return the authenticated user's profile |
| `GET` | `/api/tasks` | Bearer | List all tasks for the authenticated user |
| `POST` | `/api/tasks` | Bearer | Create a task (`title` required; optional `description`, `due_date`, `priority`, `status`) |
| `PATCH` | `/api/tasks/:id` | Bearer | Partially update an owned task |
| `DELETE` | `/api/tasks/:id` | Bearer | Delete an owned task by numeric ID |
| `GET` | `/api/chat/history` | Bearer | Fetch up to 100 saved chat messages for the authenticated user |
| `DELETE` | `/api/chat/history` | Bearer | Clear saved chat history for the authenticated user |
| `POST` | `/api/chat` | Bearer | Recall memories, run Groq chat + task tool loop, retain planning notes |
| `GET` | `/api/memories` | Bearer | Fetch stored/recalled memories, Hindsight reflection, and user bank ID |

## Project Structure

```text
LifePilot/
├── backend/
│   ├── middleware/
│   │   └── auth.js                 # Bearer token extraction and requireAuth middleware
│   ├── routes/
│   │   ├── auth.js                 # /api/auth/* routes
│   │   ├── chat.js                 # /api/chat routes, Groq tool loop, memory signals
│   │   ├── memories.js             # /api/memories inspection route
│   │   └── tasks.js                # /api/tasks CRUD routes
│   ├── services/
│   │   ├── authService.js          # Password hashing, HMAC tokens, demo seeding
│   │   ├── hindsightService.js     # Hindsight retain/recall/reflect + SQLite fallback
│   │   └── taskService.js          # Per-user SQLite task queries and validation
│   ├── tests/
│   │   ├── auth.test.js            # Auth, demo seeding, and per-user isolation tests
│   │   └── chat.test.js            # Chat tool-calling, fallback, and confirmation tests
│   ├── .env.example                # Backend environment variable template
│   ├── db.js                       # SQLite initialization and idempotent schema setup
│   ├── package.json
│   └── server.js                   # Express app setup and HTTP listener
└── frontend/
    ├── src/
    │   ├── api/
    │   │   ├── auth.js             # Signup, login, demo, and logout API helpers
    │   │   ├── chat.js             # Chat send, history fetch, and history clear helpers
    │   │   ├── client.js           # VITE_API_URL resolution, token storage, requestJson
    │   │   ├── memories.js         # Memory fetch helper
    │   │   └── tasks.js            # Task CRUD API helpers
    │   ├── components/
    │   │   ├── AuthPage.jsx        # Sign in, signup, and one-click demo access
    │   │   ├── ChatPanel.jsx       # Chat UI, tool status tags, memory disclosures
    │   │   ├── MemoryInspector.jsx # Reflection synthesis and saved memory list
    │   │   └── TaskManager.jsx     # Task list, completion toggles, quick-add form
    │   ├── App.css                 # Bento layout and component styles
    │   ├── App.jsx                 # Session state, health polling, workspace shell
    │   ├── index.css               # Design tokens and base typography
    │   └── main.jsx                # React root mount
    ├── index.html
    ├── package.json
    └── vite.config.js              # Dev/preview proxy from /api to http://localhost:5000
```

## Local Setup and Environment Variables

### 1. Backend Setup

```bash
cd backend
npm install
```

Create `backend/.env` using `backend/.env.example` as a reference:

```env
PORT=5000
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-120b
GROQ_FALLBACK_MODEL=qwen/qwen3-32b
HINDSIGHT_API_KEY=your_hindsight_api_key_here
HINDSIGHT_BASE_URL=https://api.hindsight.ai
HINDSIGHT_BANK_ID=lifepilot-default-user
AUTH_SECRET=your_random_session_secret_here
LIFEPILOT_DB_PATH=./lifepilot.db
```

Variable behavior in code:
- `PORT`: Listening port for `server.js` (defaults to `5000`).
- `GROQ_API_KEY`: Required for `POST /api/chat` (returns HTTP `503` if missing or left as `your_groq_api_key_here`).
- `GROQ_MODEL` / `GROQ_FALLBACK_MODEL`: Optional overrides defaulting to `openai/gpt-oss-120b` and `qwen/qwen3-32b`.
- `HINDSIGHT_API_KEY`: Optional. When set to a real key, enables remote Hindsight `recall`, `retain`, and `reflect`. When unset or left as the placeholder, local SQLite `memories` are used.
- `HINDSIGHT_BASE_URL` (or `HINDSIGHT_API_URL`): Optional Hindsight endpoint (defaults to `https://api.hindsight.ai`).
- `HINDSIGHT_BANK_ID`: Optional bank prefix (defaults to `lifepilot-default-user`; scoped per user as `<bankId>-u<userId>`).
- `AUTH_SECRET` (or `SESSION_SECRET`): Optional HMAC signing secret for session tokens. If omitted, `authService.js` generates and stores a random 32-byte hex secret in the SQLite `app_meta` table.
- `LIFEPILOT_DB_PATH`: Optional path to the SQLite database file (defaults to `backend/lifepilot.db`).

Start the backend and run tests:

```bash
npm start
npm test
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

In local development, `frontend/vite.config.js` proxies `/api` requests to `http://localhost:5000`. If you want to target a different backend URL locally, create `frontend/.env.local`:

```env
VITE_API_URL=http://localhost:5000
```

Additional frontend scripts:

```bash
npm run lint
npm run build
```

## Deployment Notes

### Frontend (Vercel)
- Set the project root directory to `frontend`.
- Build command: `npm run build` (outputs to `frontend/dist`).
- Configure `VITE_API_URL` in Vercel environment variables to point to your deployed backend origin (for example, `https://your-service.onrender.com`). `frontend/src/api/client.js` automatically normalizes trailing slashes and any trailing `/api` suffix.

### Backend (Render)
- Set the service root directory to `backend`.
- Build command: `npm install`
- Start command: `npm start` (`node server.js`)
- Set `GROQ_API_KEY`, `HINDSIGHT_API_KEY`, and `AUTH_SECRET` in Render environment variables. If attaching a persistent disk for SQLite, set `LIFEPILOT_DB_PATH` to a path on that disk so user accounts, tasks, and local memories persist across redeploys.
- **Root route behavior**: The backend is an API-only Express server (`GET /` returns HTTP `404` JSON `Route not found: GET /`). Configure Render's health check path to `/api/health`.

## Hindsight and References

- Hindsight GitHub: [https://github.com/vectorize-io/hindsight](https://github.com/vectorize-io/hindsight)
- Hindsight Documentation: [https://hindsight.vectorize.io/](https://hindsight.vectorize.io/)
- Vectorize — What Is Agent Memory: [https://vectorize.io/what-is-agent-memory](https://vectorize.io/what-is-agent-memory)
