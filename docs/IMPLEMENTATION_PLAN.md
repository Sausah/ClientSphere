# ClientSphere – Phased Implementation Plan

## Phase 0: Foundation, Architecture & Tooling
- Inspect environment and initialize Git repository (`main` branch).
- Create directory structure (`frontend/`, `backend/`, `ai-service/`, `database/`, `docs/`, `postman/`, `.github/workflows/`).
- Configure npm workspaces (`package.json`), `backend/package.json`, `frontend/package.json`, `ai-service/requirements.txt`, and TypeScript configs.
- Create `.gitignore` and safe `.env.example` templates.
- Create `docker-compose.yml` (`postgres` with `pgvector`, `redis`, `backend`, `ai-service`, `frontend`) and `database/init/01_init.sql`.
- Create `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION_PLAN.md`, and `docs/ASSESSMENTS.md`.
- Verify workspace config, file integrity, and Git initial commit.

## Phase 1: Database Migrations, Auth, RBAC & Multi-Tenant Isolation
- Build SQL migration runner (`backend/src/db/migrate.ts`) and core schema migrations (`001_auth_tenants.sql`).
- Implement centralized error handling, Zod validation middleware, JWT access/refresh rotation, `bcryptjs` hashing, RBAC middleware, and Swagger base setup.
- Implement auth endpoints: `register`, `login`, `refresh`, `logout`, `me`, `users` (admin management).
- Build repeatable seed script (`backend/src/db/seed.ts`) with all 5 demo roles (`admin`, `sales_manager`, `sales_rep`, `marketing`, `support`) and multi-tenant sample orgs.
- Build Next.js App Router shell, TanStack Query provider, auth context with silent refresh/session persistence, login/register pages, protected routes, and role-aware navigation.
- Write and pass Supertest auth/RBAC/isolation tests and Vitest/RTL frontend auth tests.

## Phase 2: Core CRM Entities & Relationships
- Migrations for `companies`, `contacts`, `contact_company_roles` (M:N), `leads`, `pipelines`, `pipeline_stages`, `opportunities`, `opportunity_teams` (M:N with roles).
- Backend CRUD services/routes with pagination, filtering, search, Zod validation, and transactional integrity (including Lead Conversion into Company + Contact + Opportunity).
- Frontend UI pages for Leads, Contacts, Companies (with M:N affiliation editor), Opportunities, and Opportunity Teams.
- Backend & Frontend automated tests.

## Phase 3: Pipelines, Activities, Tasks, CSV Import, Duplicate Detection, Scoring & Forecasting
- Migrations for `activities`, `tasks`, `csv_imports`, `lead_scoring_rules`, `sales_forecasts`.
- Interactive Kanban Pipeline board with drag/stage transitions and win/loss tracking.
- Activities timeline & Tasks/Follow-ups manager.
- CSV Import parser (`csv-parse`) with column mapping, validation summary, and batch persistence.
- Duplicate Detection engine (email, phone, fuzzy name via `pg_trgm`) and transactional Record Merge.
- Rule-based + engagement Lead Scoring engine and weighted Sales Forecasting module.
- Automated tests for CSV, duplicates, scoring, forecasting, and UI flows.

## Phase 4: Automation Rules, BullMQ, Integrations, Audit Logs & CRM Analytics
- Migrations for `automation_rules`, `automation_runs`, `integrations`, `webhook_deliveries`, `audit_logs`.
- BullMQ worker orchestration (with in-process fallback when Redis is unavailable in unit tests, and real Redis in runtime/integration).
- Automation rule builder & execution history.
- External integrations hub (Outbound Webhooks, Email/Calendar/Slack sandbox connectors with test delivery).
- Comprehensive immutable Audit Logs middleware & viewer.
- CRM Analytics dashboard (conversion funnel, rep leaderboard, revenue velocity, lead sources).

## Phase 5: Python FastAPI AI Service, pgvector RAG & LangGraph Agent
- Build FastAPI app (`ai-service/app/main.py`) with Pydantic v2 schemas, provider-independent LLM adapter, versioned prompts, and graceful degradation.
- Build Python ingestion pipeline & tenant/role-aware `pgvector` semantic retrieval with source citations.
- Build SSE streaming AI CRM Assistant endpoint and Lead Recommendations engine.
- Build LangGraph agent with JSON-schema tool calling, PostgreSQL checkpoint persistence, prompt-injection firewall, and human-in-the-loop approval queue before consequential CRM mutations.
- Create AI evaluation dataset and run Pytest + HTTPX evaluation & API tests.
- Integrate AI Assistant drawer, RAG citations, Lead Recommendations, and Agent Approval Inbox into Next.js frontend.

## Phase 6: E2E Verification, CI/CD, API Docs, Diagrams & Assessment Evidence
- Complete Swagger/OpenAPI spec (`backend/src/docs/openapi.ts`) and Postman collection (`postman/ClientSphere.postman_collection.json`).
- Create ER Diagram (`docs/ER_DIAGRAM.md`), Demo Login guide (`docs/DEMO_LOGIN.md`), Deployment guide (`docs/DEPLOYMENT.md`), and complete `README.md`.
- Configure GitHub Actions CI (`.github/workflows/ci.yml`).
- Run full Playwright E2E suite (auth lifecycle, CRM workflows, pipeline, AI assistant & approval).
- Execute final QA checklist (lint, typecheck, backend tests, Python tests, frontend tests, Playwright tests, migrations) and record verified evidence across all 15 assessments in `docs/ASSESSMENTS.md`.
