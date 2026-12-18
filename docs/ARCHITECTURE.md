# ClientSphere – System Architecture Document

## 1. Executive Overview

ClientSphere is an enterprise-grade multi-tenant CRM, Sales Pipeline, and Agentic Workflow Automation Platform built with a decoupled three-tier architecture:

1. **Frontend (`frontend/`)**: Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS v4 + TanStack Query v5.
2. **Core API & Workers (`backend/`)**: Node.js 22 + Express.js + TypeScript + Zod validation + PostgreSQL (`pg`) + Redis & BullMQ + Swagger/OpenAPI.
3. **AI & Agentic Service (`ai-service/`)**: Python 3.11+ + FastAPI + Pydantic v2 + LangGraph + pgvector RAG + Provider-independent LLM abstraction.

## 2. High-Level Architecture Diagram

```mermaid
flowchart TB
    User["Browser / Client"] -->|"HTTPS / REST + SSE"| NextJS["Next.js App Router Frontend (:3000)"]
    NextJS -->|"REST / JWT + HttpOnly Refresh"| ExpressAPI["Express.js TypeScript API (:4000)"]
    NextJS -->|"SSE / AI Assistant & Agent Calls"| FastAPI["FastAPI Python AI Service (:8000)"]

    ExpressAPI -->|"SQL / Transactions"| Postgres[("PostgreSQL 16 + pgvector (:5432)")]
    ExpressAPI -->|"Job Enqueue / Cache"| Redis[("Redis 7 (:6379)")]
    BullMQ["BullMQ Background Workers"] -->|"Job Processing / Retries"| Redis
    BullMQ -->|"Automation, Scoring, Webhooks"| Postgres

    FastAPI -->|"Vector Similarity & Checkpoints"| Postgres
    FastAPI -->|"CRM Tool Calls (Tenant Scoped)"| ExpressAPI
    FastAPI -->|"Provider-Independent LLM"| LLM["OpenAI / Anthropic / Gemini / Local Deterministic Mock"]
```

## 3. Multi-Tenant & Security Architecture

### 3.1 Tenant Isolation
Every CRM record (`users`, `leads`, `contacts`, `companies`, `opportunities`, `pipelines`, `activities`, `tasks`, `automation_rules`, `integrations`, `audit_logs`, `rag_documents`, `agent_checkpoints`) is scoped by `organization_id` (UUID).
- Tenant context is extracted exclusively from the verified JWT payload (`req.user.organizationId`) or internal signed service headers—never trusted from client-supplied query/body overrides.
- All SQL queries enforce `WHERE organization_id = $1` on reads, updates, and deletes.

### 3.2 Authentication & RBAC
- **Access Tokens**: Short-lived JWT (15m) signed with `JWT_ACCESS_SECRET`.
- **Refresh Tokens**: Long-lived JWT (7d) + SHA-256 hash stored in `refresh_tokens` table with `family_id`, `revoked_at`, and `replaced_by_token_id` for **rotation and reuse detection**.
- **Password Hashing**: `bcryptjs` (configurable rounds, default 12).
- **Five Roles**:
  1. `admin` — Full tenant administration, user/role management, integrations, audit logs, agent approvals.
  2. `sales_manager` — Pipeline configuration, team forecasting, deal/lead reassignment, workflow rules, approvals.
  3. `sales_rep` — Manage leads, contacts, companies, opportunities, activities, tasks, and AI assistant queries.
  4. `marketing` — Lead management, CSV import, duplicate detection/merge, scoring rules, campaign analytics.
  5. `support` — Read-only CRM accounts/contacts/opportunities, log support activities/tasks, query AI assistant.

## 4. Database & Persistence Strategy

- **PostgreSQL 16** with extensions:
  - `pgcrypto` (UUID generation)
  - `pg_trgm` (fuzzy duplicate detection via trigram similarity)
  - `vector` (`pgvector` for semantic embeddings & RAG retrieval)
- **Migrations**: Sequential, checksum-verified SQL migrations in `database/migrations/` tracked in `schema_migrations`.
- **Transactions**: Related multi-table mutations (registration + default org + default pipeline; lead conversion to contact + company + opportunity; refresh token rotation; duplicate merge) execute inside explicit `BEGIN ... COMMIT` transactions.

## 5. Asynchronous Processing (Redis & BullMQ)

Queues managed by BullMQ:
- `automation-queue`: Evaluates event-driven CRM workflow rules (`lead.created`, `lead.score_updated`, `opportunity.stage_changed`, `task.overdue`).
- `webhook-queue`: Delivers outbound integration webhooks with exponential backoff and delivery logs.
- `csv-import-queue`: Processes large CSV imports and triggers duplicate detection + lead scoring.
- `ai-ingestion-queue`: Triggers incremental `pgvector` embedding updates when CRM entities change.

## 6. AI & Agentic Architecture (`ai-service/`)

- **Provider-Independent LLM Interface**: Unified `LLMProvider` abstraction supporting OpenAI, Anthropic, Gemini, and a deterministic offline/local `mock` provider so tests and local demos work seamlessly with zero external API keys, and gracefully degrade if an external provider fails.
- **Versioned Prompts**: YAML/JSON prompt registry (`app/prompts/registry.py`) with semantic versions (`v1.0.0`, `v1.1.0`) and hash tracking.
- **Tenant & Role-Aware pgvector RAG**: Vector similarity queries strictly filter by `organization_id` and permitted `visibility_roles`, returning exact entity source references (`lead`, `contact`, `company`, `opportunity`, `note`).
- **LangGraph Agent Workflow**: Stateful graph with PostgreSQL checkpoint persistence, JSON-schema validated tools (`search_crm`, `get_lead_recommendations`, `draft_follow_up`, `propose_stage_update`, `create_task_proposal`), prompt-injection guardrails, and an explicit **Human-in-the-Loop (HITL) approval interrupt** before consequential mutations.
