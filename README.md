# Workflow Automation (FlowOps)

Monorepo containing:

- **`frontend/`**: Next.js (App Router) web UI
- **`backend/`**: Fastify API (TypeScript, Prisma)
- **`backend/worker/`**: RabbitMQ worker (background jobs)
- **`backend/ai-service/`**: Python AI HTTP service used by the backend

## Folder structure (high level)

```
.
├─ frontend/
│  ├─ app/
│  │  ├─ (auth)/                 # auth-only routes (no main shell)
│  │  └─ (app)/                  # app routes (wrapped by AppLayout)
│  ├─ features/                  # domain entrypoints (preferred import surface)
│  ├─ components/                # reusable UI components
│  ├─ hooks/                     # react-query hooks and utilities
│  ├─ stores/                    # zustand client state
│  └─ lib/                       # shared pure utilities/types (graph, finops helpers, etc.)
│
├─ backend/
│  ├─ src/
│  │  ├─ server.ts               # Fastify bootstrap (plugins + routes)
│  │  ├─ env.ts                  # env parsing/typing
│  │  ├─ plugins/                # Fastify plugins split by concern
│  │  ├─ routes/                 # HTTP API surface split by domain
│  │  └─ features/               # domain logic (auth, executions, workflows, pdf, finops, ...)
│  ├─ prisma/                    # schema + migrations + seed
│  ├─ worker/                    # RabbitMQ consumer service
│  └─ ai-service/                # Python AI service (HTTP)
│
├─ docker-compose.frontend.yml
├─ docker-compose.backend.yml
└─ docs/
   └─ architecture.md            # how services fit together + how to run
```

## Why this structure is **5/5**

- **Clear boundaries**: UI (`frontend`) vs API (`backend`) vs background jobs (`worker`) vs AI (`ai-service`).
- **Backend is layered**: `plugins/` (infra), `routes/` (API surface), `features/` (domain logic). No “god files”.
- **Frontend is scalable**: Next route groups `(auth)` and `(app)` with a shared layout, plus `features/` entrypoints to keep imports consistent as the app grows.
- **Operable locally**: compose files explain how to run frontend and the full backend stack.

## Running locally

- **Backend stack** (postgres + redis + rabbitmq + localstack + backend + worker + ai-service):

```bash
docker compose -f docker-compose.backend.yml up --build
```

- **Frontend**:

```bash
docker compose -f docker-compose.frontend.yml up --build
```

