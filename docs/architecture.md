# Architecture & Folder Structure

This repo is a small monorepo with three runnable services:

- **Frontend**: Next.js (App Router) UI
- **Backend**: Fastify API (TypeScript, Prisma)
- **Worker**: RabbitMQ consumer (background jobs)
- **AI service**: Python service (HTTP) used by backend for AI tasks

## Top-level layout

- `frontend/`: Next.js application
- `backend/`: Fastify API + Prisma, plus additional services under `backend/`
  - `backend/ai-service/`: Python AI HTTP service
  - `backend/worker/`: RabbitMQ worker
- `docker-compose.frontend.yml`: runs frontend container
- `docker-compose.backend.yml`: runs backend + infra (postgres/redis/rabbitmq/localstack) + worker + ai-service

## Frontend structure (`frontend/`)

- `app/`: Next.js App Router routes
  - `(auth)/...`: unauthenticated pages (ex: login)
  - `(app)/...`: authenticated app pages (wrapped by `(app)/layout.tsx` which renders `AppLayout`)
- `components/`: shared UI components
- `features/`: feature-level entrypoints and UI modules (preferred import surface)
  - `features/workflows/`: workflow/execution hooks and UI
  - `features/finops/`: finops hooks and store entrypoints
  - `features/settings/`: settings UI entrypoints
- `hooks/`: react-query hooks and small utilities (internal building blocks)
- `stores/`: Zustand stores (client-side state)
- `lib/`: pure utilities + shared types (ex: workflow graph geometry)

## Backend structure (`backend/`)

### Main API (`backend/src/`)

- `server.ts`: Fastify bootstrap (register plugins + register routes)
- `env.ts`: environment parsing/typing
- `plugins/`: Fastify plugins split by concern (cors/cookie/jwt/redis/websocket/prisma)
- `routes/`: HTTP API surface split by domain (auth, workflows, executions, finops, notifications, templates, node-definitions)
- `features/`: domain logic modules
  - `features/auth/*`: auth + oauth + session helpers
  - `features/builder/*`: builder AI client + layout helpers
  - `features/executions/*`: execution engine
  - `features/workflows/*`: workflow validation + node definitions
  - `features/finops/*`: finops queries + AI enrichment
  - `features/pdf/*`: pdf rendering + storage helpers
  - `features/avatars/*`: avatar storage helpers
  - `features/notifications/*`: websocket notification fanout
- `prisma/`: schema + migrations + seed scripts

### Worker (`backend/worker/`)

Consumes RabbitMQ messages (default queue `flowops.jobs`). Intended for:

- long-running workflow runs
- retries/dead-letter flows
- PDF export jobs
- webhook processing

### AI service (`backend/ai-service/`)

Python HTTP service (Uvicorn). The backend calls this service to produce AI responses and can be configured to use multiple providers and fallback behavior (see compose env).

## How to run (Docker)

### Backend stack (recommended for local dev)

From repo root:

```bash
docker compose -f docker-compose.backend.yml up --build
```

This starts:

- Postgres (mapped to host `5433`)
- Redis (`6379`)
- RabbitMQ (`5672`, management UI `15672`)
- LocalStack (S3 emulation on `4566`)
- Backend API (mapped to host `3001`)
- Worker (no ports; consumes queue)
- AI service (mapped to host `8000`)

### Frontend

From repo root:

```bash
docker compose -f docker-compose.frontend.yml up --build
```

Frontend is served on host `3000`.

## How requests flow (high level)

- **UI** (`frontend/app/(app)/...`) calls hooks (react-query) which call backend HTTP endpoints.
- **Backend routes** (`backend/src/routes/*`) do validation/auth and then call feature modules (`backend/src/features/*`).
- **AI**: builder/finops endpoints call the python AI service when needed.
- **Background jobs**: backend can enqueue jobs to RabbitMQ; worker consumes them.

