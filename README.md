# ClientSphere – Enterprise CRM, Sales Pipeline & Agentic Workflow Platform

ClientSphere is a production-style, multi-tenant CRM platform built with Next.js App Router, Express.js + TypeScript, PostgreSQL + `pgvector`, Redis + BullMQ, and a Python FastAPI + LangGraph AI microservice.

## Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query v5
- **Backend**: Node.js 22, Express.js, TypeScript, Zod, PostgreSQL (`pg`), Redis & BullMQ, Swagger/OpenAPI
- **AI Service**: Python 3.11+, FastAPI, Pydantic v2, LangGraph, `pgvector` RAG, Provider-independent LLM
- **Testing**: Vitest, Supertest, React Testing Library, Pytest, HTTPX, Playwright
- **Infrastructure**: Docker, Docker Compose, GitHub Actions

## Repository Structure

```text
clientspher/
├── frontend/          # Next.js App Router frontend
├── backend/           # Express.js TypeScript API & BullMQ workers
├── ai-service/        # Python FastAPI RAG & LangGraph agent service
├── database/          # Postgres init scripts, SQL migrations, seeds
├── docs/              # Architecture, plan, ER diagram, assessment tracker
├── postman/           # Postman collection & environment
└── .github/workflows/ # CI/CD pipelines
```

## Quick Start (PowerShell)

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md), and [docs/ASSESSMENTS.md](docs/ASSESSMENTS.md) for current phase status and setup details.
