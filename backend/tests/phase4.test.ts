import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runMigrations } from '../src/db/migrate';
import { pool } from '../src/db/pool';
import { seedDatabase } from '../src/db/seed';

const app = createApp();

describe('Phase 4: Automations, Integrations, Audit Logs & Analytics', () => {
  let adminToken = '';
  let repToken = '';

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const adminRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    adminToken = adminRes.body.data.accessToken;

    const repRes = await request(app).post('/api/v1/auth/login').send({
      email: 'rep@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    repToken = repRes.body.data.accessToken;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates sandbox integration, dispatches test event, creates automation rule, triggers on lead creation, and logs audit trail', async () => {
    // Create Slack Sandbox Integration
    const intRes = await request(app)
      .post('/api/v1/integrations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        provider: 'slack_sandbox',
        name: 'Sales Deal Alerts #revenue',
        signingSecret: 'local_test_hmac_secret',
        config: { channel: '#revenue' },
      });
    expect(intRes.status).toBe(201);
    const integrationId = intRes.body.data.integration.id;

    // Test delivery
    const testDelRes = await request(app)
      .post(`/api/v1/integrations/${integrationId}/test`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventType: 'crm.sandbox_test', payload: { deal: 'Test Deal' } });
    expect(testDelRes.status).toBe(200);
    expect(testDelRes.body.data.delivery.status).toBe('delivered');

    // Create Automation Rule triggered on lead.created -> dispatch_webhook
    const ruleRes = await request(app)
      .post('/api/v1/automations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Notify Slack on New Lead',
        triggerEvent: 'lead.created',
        actionType: 'dispatch_webhook',
        actionConfig: { integrationId },
      });
    expect(ruleRes.status).toBe(201);
    const ruleId = ruleRes.body.data.rule.id;

    // Create a lead to fire the automation event
    const leadRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${repToken}`)
      .send({
        firstName: 'Nova',
        lastName: 'Prime',
        email: `nova.${Date.now()}@nova.example`,
        companyName: 'Nova Dynamics',
        jobTitle: 'VP Sales',
        estimatedValue: 50000,
      });
    expect(leadRes.status).toBe(201);

    // Verify automation run history
    const runsRes = await request(app)
      .get(`/api/v1/automations/${ruleId}/runs`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(runsRes.status).toBe(200);
    expect(runsRes.body.data.runs.length).toBeGreaterThanOrEqual(1);

    // Verify audit logs accessible to admin, blocked for sales_rep
    const repAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${repToken}`);
    expect(repAudit.status).toBe(403);

    const adminAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.data.items.length).toBeGreaterThanOrEqual(1);

    // Verify analytics endpoints
    const overviewRes = await request(app)
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${repToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.kpis).toHaveProperty('totalLeads');

    const funnelRes = await request(app)
      .get('/api/v1/analytics/funnel')
      .set('Authorization', `Bearer ${repToken}`);
    expect(funnelRes.status).toBe(200);
    expect(funnelRes.body.data.stages.length).toBeGreaterThanOrEqual(4);
  });
});
