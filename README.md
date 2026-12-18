# ClientSphere – Enterprise CRM, Sales Pipeline & Agentic Workflow Platform

ClientSphere is a production-style, multi-tenant CRM platform built with **Next.js App Router**, **Express.js + TypeScript**, **PostgreSQL + `pgvector`**, **Redis + BullMQ**, and a **Python FastAPI + LangGraph** AI microservice.

## Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query v5
- **Backend**: Node.js 22, Express.js, TypeScript, Zod, PostgreSQL (`pg`), Redis & BullMQ, Swagger/OpenAPI
- **AI Service**: Python 3.11+, FastAPI, Pydantic v2, LangGraph, `pgvector` RAG, Provider-independent LLM
- **Testing**: Vitest, Supertest, React Testing Library, Pytest, HTTPX, Playwright
- **Infrastructure**: Docker, Docker Compose, GitHub Actions

## Documentation

- [Architecture Document](docs/ARCHITECTURE.md)
- [Database ER Diagram](docs/ER_DIAGRAM.md)
- [Phased Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [15 Assessments Tracking Matrix](docs/ASSESSMENTS.md)
- [Demo Login Guide](docs/DEMO_LOGIN.md)
- [Deployment Guide](docs/DEPLOYMENT.md)

## Quick Start (PowerShell)

### 1. Environment & Infrastructure
```powershell
Copy-Item .env.example .env
docker-compose up -d postgres redis
```

### 2. Install Dependencies
```powershell
npm install
python -m venv ai-service\.venv
ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
```

### 3. Migrate & Seed Database
```powershell
npm run db:migrate
npm run db:seed
```

### 4. Run Services
```powershell
# Terminal 1 - Backend API (:4000) & Swagger (:4000/api/docs)
npm run dev:backend

# Terminal 2 - Python AI Service (:8000) & FastAPI Docs (:8000/docs)
ai-service\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir ai-service --port 8000 --reload

# Terminal 3 - Next.js Frontend (:3000)
npm run dev:frontend
```

### 5. Run Full Test & QA Suite
```powershell
npm run lint
npm run typecheck
npm run test:backend
npm run test:frontend
ai-service\.venv\Scripts\python.exe -m ruff check ai-service\app ai-service\tests
ai-service\.venv\Scripts\python.exe -m pytest ai-service\tests -v
```
