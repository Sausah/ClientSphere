# ClientSphere – Demo Login Procedure

## Security Notice
No real credentials or production secrets are stored in this repository. Demo accounts are created locally by running the idempotent seed script (`npm run db:seed`), which hashes the password configured in `DEMO_SEED_PASSWORD` (in your local `.env`).

## Step 1: Configure Local `.env`
Copy `.env.example` to `.env` and set `DEMO_SEED_PASSWORD` (for local evaluation, e.g. `DemoPass!2026` if not overridden):
```powershell
Copy-Item .env.example .env
```

## Step 2: Run Migrations & Seed
```powershell
npm run db:migrate
npm run db:seed
```

## Step 3: Seeded Demo Accounts (5 Enterprise Roles + Isolation Tenant)

| Organization | Role | Email | Capabilities |
|---|---|---|---|
| Acme Global Corp | `admin` | `admin@acme.clientsphere.local` | Full tenant administration, RBAC, audit logs, integrations, AI HITL approvals |
| Acme Global Corp | `sales_manager` | `manager@acme.clientsphere.local` | Pipeline config, forecasting, opportunity teams, automations, AI approvals |
| Acme Global Corp | `sales_rep` | `rep@acme.clientsphere.local` | Leads, contacts, companies, opportunities, Kanban stage moves, AI copilot |
| Acme Global Corp | `marketing` | `marketing@acme.clientsphere.local` | Leads, contacts, CSV import, duplicate detection/merge, scoring rules, RAG sync |
| Acme Global Corp | `support` | `support@acme.clientsphere.local` | Read CRM records, log support activities/tasks, role-scoped AI assistant |
| Beta Ventures LLC | `admin` | `admin@beta.clientsphere.local` | Separate tenant to verify strict cross-tenant isolation |

## Step 4: Sign In via UI
1. Open `http://localhost:3000/login`.
2. Click any role preset in the **Seeded Demo Accounts** panel to auto-fill the email.
3. Enter your local `DEMO_SEED_PASSWORD` and click **Sign In**.
