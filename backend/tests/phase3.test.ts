import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runMigrations } from '../src/db/migrate';
import { pool } from '../src/db/pool';
import { seedDatabase } from '../src/db/seed';

const app = createApp();

describe('Phase 3: Activities, Tasks, CSV Import, Duplicates, Scoring & Forecasting', () => {
  let marketingToken = '';
  let managerToken = '';

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const mktRes = await request(app).post('/api/v1/auth/login').send({
      email: 'marketing@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    marketingToken = mktRes.body.data.accessToken;

    const mgrRes = await request(app).post('/api/v1/auth/login').send({
      email: 'manager@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    managerToken = mgrRes.body.data.accessToken;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('imports CSV leads, skips duplicates, detects fuzzy duplicates, and merges records transactionally', async () => {
    const suffix = Date.now();
    const csv = [
      'first_name,last_name,email,company_name,job_title,estimated_value',
      `Clara,Oswald,clara.${suffix}@tardis.example,Tardis Labs,Director of Ops,40000`,
      `Clara,Oswald,clara.${suffix}@tardis.example,Tardis Labs,Director of Ops,40000`,
      ',MissingFirst,bad@example.com,NoName,VP,1000',
    ].join('\n');

    const importRes = await request(app)
      .post('/api/v1/imports/csv')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({ entityType: 'leads', filename: 'q4_leads.csv', csvContent: csv });

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.report.importedCount).toBe(1);
    expect(importRes.body.data.report.duplicateCount).toBe(1);
    expect(importRes.body.data.report.errorCount).toBe(1);

    // Create a second lead with slightly different email to trigger fuzzy name duplicate detection
    const dupLead = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        firstName: 'Clara',
        lastName: 'Oswald',
        email: `clara.alt.${suffix}@tardis.example`,
        companyName: 'Tardis Labs',
      });
    expect(dupLead.status).toBe(201);

    const dupsRes = await request(app)
      .get('/api/v1/duplicates?entityType=leads')
      .set('Authorization', `Bearer ${marketingToken}`);
    expect(dupsRes.status).toBe(200);
    const pair = dupsRes.body.data.duplicates.find(
      (d: { primary_id: string; duplicate_id: string }) =>
        d.primary_id === dupLead.body.data.lead.id || d.duplicate_id === dupLead.body.data.lead.id
    );
    expect(pair).toBeTruthy();

    const mergeRes = await request(app)
      .post('/api/v1/duplicates/merge')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        entityType: 'leads',
        primaryId: pair.primary_id,
        duplicateIds: [pair.duplicate_id],
      });
    expect(mergeRes.status).toBe(200);
    expect(mergeRes.body.data.mergedCount).toBe(1);
  });

  it('logs activities, completes tasks with activity audit, recalculates lead scores, and computes forecast', async () => {
    const leadRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        firstName: 'Sora',
        lastName: 'Takahashi',
        email: `sora.${Date.now()}@zenith.example`,
        jobTitle: 'VP Revenue',
        companyName: 'Zenith AI',
        estimatedValue: 60000,
      });
    const leadId = leadRes.body.data.lead.id;

    // Create scoring rule
    const ruleRes = await request(app)
      .post('/api/v1/scoring-rules')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        name: 'Zenith Target Account Bonus',
        fieldName: 'company_name',
        operator: 'contains',
        matchValue: 'Zenith',
        points: 15,
      });
    expect(ruleRes.status).toBe(201);

    // Log activity & create/complete follow-up task
    const actRes = await request(app)
      .post('/api/v1/activities')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        entityType: 'lead',
        entityId: leadId,
        activityType: 'call',
        subject: 'Intro discovery call',
        durationMinutes: 25,
      });
    expect(actRes.status).toBe(201);

    const taskRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        title: 'Send Zenith security architecture deck',
        entityType: 'lead',
        entityId: leadId,
        priority: 'high',
      });
    expect(taskRes.status).toBe(201);

    const completeRes = await request(app)
      .post(`/api/v1/tasks/${taskRes.body.data.task.id}/complete`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.task.status).toBe('completed');

    // Recalculate lead score
    const scoreRes = await request(app)
      .post(`/api/v1/leads/${leadId}/recalculate-score`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(scoreRes.status).toBe(200);
    expect(scoreRes.body.data.lead.score).toBeGreaterThanOrEqual(85);

    // Forecast summary
    const forecastRes = await request(app)
      .get('/api/v1/forecasts?period=2026-Q4')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(forecastRes.status).toBe(200);
    expect(forecastRes.body.data.summary).toHaveProperty('weightedForecast');
    expect(forecastRes.body.data.stageBreakdown.length).toBeGreaterThanOrEqual(4);
  });
});
