import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runMigrations } from '../src/db/migrate';
import { pool } from '../src/db/pool';
import { seedDatabase } from '../src/db/seed';

const app = createApp();

describe('Phase 2: Core CRM Entities, M:N Relationships, Lead Conversion & Teams', () => {
  let acmeRepToken = '';
  let acmeManagerToken = '';
  let acmeSupportToken = '';
  let betaAdminToken = '';
  let acmeRepUserId = '';
  let acmeManagerUserId = '';

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const repRes = await request(app).post('/api/v1/auth/login').send({
      email: 'rep@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    acmeRepToken = repRes.body.data.accessToken;
    acmeRepUserId = repRes.body.data.user.userId;

    const mgrRes = await request(app).post('/api/v1/auth/login').send({
      email: 'manager@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    acmeManagerToken = mgrRes.body.data.accessToken;
    acmeManagerUserId = mgrRes.body.data.user.userId;

    const supRes = await request(app).post('/api/v1/auth/login').send({
      email: 'support@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    acmeSupportToken = supRes.body.data.accessToken;

    const betaRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@beta.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    betaAdminToken = betaRes.body.data.accessToken;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates companies, contacts, and M:N contact-company affiliations with tenant isolation', async () => {
    const comp1 = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({ name: 'Hyperion Cloud Ltd', domain: 'hyperion.example', industry: 'SaaS', employeeCount: 450 });
    expect(comp1.status).toBe(201);

    const comp2 = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({ name: 'Hyperion Advisory Board', domain: 'hyperion-adv.example', industry: 'Consulting' });
    expect(comp2.status).toBe(201);

    const contact = await request(app)
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({
        firstName: 'Maya',
        lastName: 'Lin',
        email: `maya.lin.${Date.now()}@hyperion.example`,
        jobTitle: 'VP Engineering',
      });
    expect(contact.status).toBe(201);
    const contactId = contact.body.data.contact.id;

    // Link contact to 2 companies (M:N)
    const link1 = await request(app)
      .post(`/api/v1/contacts/${contactId}/companies`)
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({ companyId: comp1.body.data.company.id, roleTitle: 'VP Engineering', isPrimary: true });
    expect(link1.status).toBe(201);

    const link2 = await request(app)
      .post(`/api/v1/contacts/${contactId}/companies`)
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({ companyId: comp2.body.data.company.id, roleTitle: 'Advisor', isPrimary: false });
    expect(link2.status).toBe(201);

    const detail = await request(app)
      .get(`/api/v1/contacts/${contactId}`)
      .set('Authorization', `Bearer ${acmeSupportToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.contact.companies).toHaveLength(2);

    // Support cannot create companies
    const supCreate = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${acmeSupportToken}`)
      .send({ name: 'Blocked Co' });
    expect(supCreate.status).toBe(403);

    // Beta tenant cannot read Acme contact
    const crossRead = await request(app)
      .get(`/api/v1/contacts/${contactId}`)
      .set('Authorization', `Bearer ${betaAdminToken}`);
    expect(crossRead.status).toBe(404);
  });

  it('creates a lead, scores it, converts it transactionally, moves stage, and assigns an opportunity team', async () => {
    const leadRes = await request(app)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({
        firstName: 'Liam',
        lastName: 'OConnor',
        email: `liam.${Date.now()}@solaris.example`,
        phone: '+1-555-0199',
        companyName: `Solaris Robotics ${Date.now()}`,
        jobTitle: 'Chief Technology Officer',
        source: 'referral',
        estimatedValue: 85000,
      });
    expect(leadRes.status).toBe(201);
    const lead = leadRes.body.data.lead;
    expect(lead.score).toBeGreaterThanOrEqual(80);

    const convRes = await request(app)
      .post(`/api/v1/leads/${lead.id}/convert`)
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({ createOpportunity: true, opportunityAmount: 90000 });
    expect(convRes.status).toBe(200);
    expect(convRes.body.data.lead.status).toBe('converted');
    expect(convRes.body.data.company.id).toBeTruthy();
    expect(convRes.body.data.contact.id).toBeTruthy();
    const oppId = convRes.body.data.opportunity.id;

    // Fetch pipeline board and move stage to Proposal
    const boardRes = await request(app)
      .get('/api/v1/pipelines/board')
      .set('Authorization', `Bearer ${acmeRepToken}`);
    expect(boardRes.status).toBe(200);
    const proposalStage = boardRes.body.data.stages.find(
      (s: { name: string }) => s.name === 'Proposal'
    );
    expect(proposalStage).toBeTruthy();

    const moveRes = await request(app)
      .patch(`/api/v1/opportunities/${oppId}/stage`)
      .set('Authorization', `Bearer ${acmeRepToken}`)
      .send({ stageId: proposalStage.id });
    expect(moveRes.status).toBe(200);
    expect(moveRes.body.data.opportunity.probability).toBe(60);

    // Add Sales Manager as Executive Sponsor on Opportunity Team
    const teamRes = await request(app)
      .post(`/api/v1/opportunities/${oppId}/team`)
      .set('Authorization', `Bearer ${acmeManagerToken}`)
      .send({
        userId: acmeManagerUserId,
        teamRole: 'executive_sponsor',
        splitPercentage: 20,
      });
    expect(teamRes.status).toBe(201);

    const oppDetail = await request(app)
      .get(`/api/v1/opportunities/${oppId}`)
      .set('Authorization', `Bearer ${acmeRepToken}`);
    expect(oppDetail.status).toBe(200);
    const teamUserIds = oppDetail.body.data.opportunity.team.map(
      (t: { user_id: string }) => t.user_id
    );
    expect(teamUserIds).toContain(acmeRepUserId);
    expect(teamUserIds).toContain(acmeManagerUserId);
  });
});
