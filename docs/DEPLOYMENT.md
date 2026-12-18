# ClientSphere – Deployment & Operations Guide

## 1. Docker Compose Deployment (Recommended)

1. Copy `.env.example` to `.env` and generate strong secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `POSTGRES_PASSWORD`, and `INTERNAL_SERVICE_SECRET`.
2. Start all services (`postgres` with `pgvector`, `redis`, `backend`, `ai-service`, `frontend`):
   ```powershell
   docker-compose up --build -d
   ```
3. Run database migrations and optional demo seed:
   ```powershell
   docker-compose exec backend node dist/db/migrate.js
   ```

## 2. Production Hardening Checklist

- Set `NODE_ENV=production` so refresh-token cookies enforce `Secure` over HTTPS.
- Disable demo seeding (`ENABLE_DEMO_SEED=false`) in production environments.
- Configure external LLM keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`) and set `AI_PROVIDER` accordingly; if unavailable, ClientSphere degrades safely to the local deterministic provider.
- Place a TLS reverse proxy (Nginx / Caddy / Cloud Load Balancer) in front of ports `3000`, `4000`, and `8000`.
