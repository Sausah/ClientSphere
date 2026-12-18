import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { ensureDefaultPipeline } from '../services/pipelines.service';
import { UserRole } from '../types/auth';
import { runMigrations } from './migrate';
import { pool, withTransaction } from './pool';

export interface SeedAccountSpec {
  email: string;
  fullName: string;
  role: UserRole;
  orgSlug: string;
  orgName: string;
}

export const DEMO_ACCOUNTS: SeedAccountSpec[] = [
  {
    email: 'admin@acme.clientsphere.local',
    fullName: 'Elena Vance',
    role: 'admin',
    orgSlug: 'acme-global',
    orgName: 'Acme Global Corp',
  },
  {
    email: 'manager@acme.clientsphere.local',
    fullName: 'Marcus Sterling',
    role: 'sales_manager',
    orgSlug: 'acme-global',
    orgName: 'Acme Global Corp',
  },
  {
    email: 'rep@acme.clientsphere.local',
    fullName: 'Aria Patel',
    role: 'sales_rep',
    orgSlug: 'acme-global',
    orgName: 'Acme Global Corp',
  },
  {
    email: 'marketing@acme.clientsphere.local',
    fullName: 'Devon Brooks',
    role: 'marketing',
    orgSlug: 'acme-global',
    orgName: 'Acme Global Corp',
  },
  {
    email: 'support@acme.clientsphere.local',
    fullName: 'Nadia Kim',
    role: 'support',
    orgSlug: 'acme-global',
    orgName: 'Acme Global Corp',
  },
  {
    email: 'admin@beta.clientsphere.local',
    fullName: 'Victor Reyes',
    role: 'admin',
    orgSlug: 'beta-ventures',
    orgName: 'Beta Ventures LLC',
  },
];

export async function seedDatabase(): Promise<{
  organizationsSeeded: number;
  usersSeeded: number;
}> {
  if (env.ENABLE_DEMO_SEED !== 'true') {
    console.log('ENABLE_DEMO_SEED is not true; skipping seed.');
    return { organizationsSeeded: 0, usersSeeded: 0 };
  }

  await runMigrations();

  const passwordHash = await bcrypt.hash(env.DEMO_SEED_PASSWORD, env.BCRYPT_ROUNDS);
  let orgsCount = 0;
  let usersCount = 0;

  await withTransaction(async (client) => {
    const orgMap = new Map<string, string>();
    const userMap = new Map<string, string>();

    for (const acc of DEMO_ACCOUNTS) {
      if (!orgMap.has(acc.orgSlug)) {
        const orgRes = await client.query<{ id: string }>(
          `INSERT INTO organizations (name, slug, plan)
           VALUES ($1, $2, 'enterprise')
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
           RETURNING id`,
          [acc.orgName, acc.orgSlug]
        );
        orgMap.set(acc.orgSlug, orgRes.rows[0].id);
        orgsCount++;
      }

      const orgId = orgMap.get(acc.orgSlug)!;
      const uRes = await client.query<{ id: string }>(
        `INSERT INTO users (organization_id, email, password_hash, full_name, role, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (email) DO UPDATE
         SET organization_id = EXCLUDED.organization_id,
             full_name = EXCLUDED.full_name,
             role = EXCLUDED.role,
             is_active = TRUE,
             updated_at = NOW()
         RETURNING id`,
        [orgId, acc.email, passwordHash, acc.fullName, acc.role]
      );
      userMap.set(acc.email, uRes.rows[0].id);
      usersCount++;
    }

    const acmeId = orgMap.get('acme-global')!;
    const repId = userMap.get('rep@acme.clientsphere.local')!;
    const mgrId = userMap.get('manager@acme.clientsphere.local')!;
    const adminId = userMap.get('admin@acme.clientsphere.local')!;

    const { pipelineId, stages } = await ensureDefaultPipeline(acmeId, client);

    const existingDemoOpp = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM opportunities
       WHERE organization_id = $1 AND name = 'Aether Global Enterprise CRM Rollout'`,
      [acmeId]
    );

    if (Number(existingDemoOpp.rows[0]?.count ?? 0) === 0) {
      const c1 = await client.query<{ id: string }>(
        `INSERT INTO companies (organization_id, name, domain, industry, employee_count, annual_revenue, owner_id, created_by)
         VALUES ($1, 'Aether Cloud Systems', 'aethercloud.example', 'Enterprise SaaS', 850, 42000000, $2, $3)
         RETURNING id`,
        [acmeId, repId, adminId]
      );
      const c2 = await client.query<{ id: string }>(
        `INSERT INTO companies (organization_id, name, domain, industry, employee_count, annual_revenue, owner_id, created_by)
         VALUES ($1, 'Meridian HealthTech', 'meridianhealth.example', 'Healthcare', 1200, 78000000, $2, $3)
         RETURNING id`,
        [acmeId, mgrId, adminId]
      );

      const ct1 = await client.query<{ id: string }>(
        `INSERT INTO contacts (organization_id, first_name, last_name, email, phone, job_title, owner_id, created_by)
         VALUES ($1, 'Sophia', 'Chen', 'sophia.chen@aethercloud.example', '+1-415-555-0142', 'VP of Revenue Operations', $2, $3)
         RETURNING id`,
        [acmeId, repId, adminId]
      );
      const ct2 = await client.query<{ id: string }>(
        `INSERT INTO contacts (organization_id, first_name, last_name, email, phone, job_title, owner_id, created_by)
         VALUES ($1, 'Daniel', 'Morales', 'daniel.morales@meridianhealth.example', '+1-646-555-0188', 'Chief Information Officer', $2, $3)
         RETURNING id`,
        [acmeId, mgrId, adminId]
      );

      // M:N contact-company affiliations (Sophia advises Meridian as well)
      await client.query(
        `INSERT INTO contact_company_roles (organization_id, contact_id, company_id, role_title, is_primary)
         VALUES
           ($1, $2, $3, 'VP of Revenue Operations', TRUE),
           ($1, $2, $4, 'Board Advisor', FALSE),
           ($1, $5, $4, 'Chief Information Officer', TRUE)`,
        [acmeId, ct1.rows[0].id, c1.rows[0].id, c2.rows[0].id, ct2.rows[0].id]
      );

      await client.query(
        `INSERT INTO leads (organization_id, first_name, last_name, email, phone, company_name, job_title, source, status, score, estimated_value, notes, owner_id, created_by)
         VALUES
           ($1, 'Oliver', 'Grant', 'oliver.grant@quantum-fin.example', '+1-212-555-0170', 'Quantum FinTech', 'VP of Engineering', 'referral', 'qualified', 92, 120000, 'Requested enterprise security whitepaper and multi-tenant SOC2 overview.', $2, $3),
           ($1, 'Priya', 'Nair', 'priya.nair@vanguard-ai.example', '+1-650-555-0192', 'Vanguard Robotics', 'Director of Sales Ops', 'website', 'contacted', 78, 65000, 'Evaluating CRM migration from legacy spreadsheet stack.', $2, $3),
           ($1, 'Ethan', 'Cole', 'ethan.cole@lumina-retail.example', '+1-312-555-0115', 'Lumina Retail Group', 'Operations Manager', 'outbound', 'new', 54, 28000, 'Inbound demo request for pipeline automation.', $4, $3)`,
        [acmeId, repId, adminId, mgrId]
      );

      const qualStage = stages[0];
      const propStage = stages[2];
      const negStage = stages[3];
      const wonStage = stages[4];

      const o1 = await client.query<{ id: string }>(
        `INSERT INTO opportunities (organization_id, name, company_id, primary_contact_id, pipeline_id, stage_id, owner_id, amount, probability, expected_close_date, status, description, created_by)
         VALUES ($1, 'Aether Global Enterprise CRM Rollout', $2, $3, $4, $5, $6, 145000, $7, '2026-12-28', 'open', 'Full 250-seat deployment with AI RAG copilot.', $8)
         RETURNING id`,
        [acmeId, c1.rows[0].id, ct1.rows[0].id, pipelineId, negStage.id, repId, negStage.probability, adminId]
      );
      await client.query(
        `INSERT INTO opportunities (organization_id, name, company_id, primary_contact_id, pipeline_id, stage_id, owner_id, amount, probability, expected_close_date, status, description, created_by)
         VALUES
           ($1, 'Meridian HealthTech Compliance Expansion', $2, $3, $4, $5, $6, 95000, $7, '2027-01-15', 'open', 'HIPAA-ready workflow automation expansion.', $8),
           ($1, 'Aether Analytics Add-On', $9, $10, $4, $11, $6, 48000, $12, '2026-11-30', 'won', 'Signed annual expansion contract.', $8)`,
        [
          acmeId,
          c2.rows[0].id,
          ct2.rows[0].id,
          pipelineId,
          propStage.id,
          mgrId,
          propStage.probability,
          adminId,
          c1.rows[0].id,
          ct1.rows[0].id,
          wonStage.id,
          wonStage.probability,
        ]
      );

      await client.query(
        `INSERT INTO opportunity_teams (organization_id, opportunity_id, user_id, team_role, split_percentage)
         VALUES
           ($1, $2, $3, 'owner', 80),
           ($1, $2, $4, 'executive_sponsor', 20)`,
        [acmeId, o1.rows[0].id, repId, mgrId]
      );

      await client.query(
        `INSERT INTO activities (organization_id, entity_type, entity_id, activity_type, subject, body, created_by)
         VALUES ($1, 'opportunity', $2, 'meeting', 'Executive Security & Architecture Review', 'Reviewed tenant isolation, JWT rotation, and pgvector RAG source citations with Sophia Chen.', $3)`,
        [acmeId, o1.rows[0].id, repId]
      );

      await client.query(
        `INSERT INTO tasks (organization_id, title, description, entity_type, entity_id, assigned_to, priority, status, created_by)
         VALUES ($1, 'Send MSA Redlines to Aether Legal', 'Confirm SOC2 addendum and SLA response tiers.', 'opportunity', $2, $3, 'high', 'pending', $4)`,
        [acmeId, o1.rows[0].id, repId, mgrId]
      );

      await client.query(
        `INSERT INTO lead_scoring_rules (organization_id, name, field_name, operator, match_value, points)
         VALUES ($1, 'Executive Title Priority', 'job_title', 'contains', 'VP', 15)`,
        [acmeId]
      );

      await client.query(
        `INSERT INTO integrations (organization_id, provider, name, config, is_active, created_by)
         VALUES ($1, 'slack_sandbox', 'Revenue Alerts #enterprise-deals', '{"channel":"#enterprise-deals"}'::jsonb, TRUE, $2)`,
        [acmeId, adminId]
      );

      await client.query(
        `INSERT INTO automation_rules (organization_id, name, description, trigger_event, action_type, action_config, is_active, created_by)
         VALUES ($1, 'High-Score Lead Follow-Up', 'Automatically creates an urgent task when a lead scores 80+', 'lead.high_score', 'create_task', '{"taskTitle":"Immediate outreach for high-intent lead","priority":"urgent"}'::jsonb, TRUE, $2)`,
        [acmeId, adminId]
      );

      void qualStage;
    }
  });

  return { organizationsSeeded: orgsCount, usersSeeded: usersCount };
}

if (require.main === module) {
  seedDatabase()
    .then(async (res) => {
      console.log(
        `Seeded ${res.organizationsSeeded} organizations and ${res.usersSeeded} users.`
      );
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await pool.end();
      process.exit(1);
    });
}
