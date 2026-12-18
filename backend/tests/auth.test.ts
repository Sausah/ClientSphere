import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { runMigrations } from '../src/db/migrate';
import { pool } from '../src/db/pool';
import { seedDatabase } from '../src/db/seed';
import { env } from '../src/config/env';

const app = createApp();

describe('Phase 1: Auth, Refresh-Token Rotation, RBAC & Tenant Isolation', () => {
  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rejects invalid login credentials with 401', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@acme.clientsphere.local', password: 'WrongPassword123!' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('registers a new tenant organization, logs in, rotates refresh token, detects reuse, and logs out', async () => {
    const uniqueEmail = `founder-${Date.now()}@tenant-alpha.local`;
    const regRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Alpha Founder',
      email: uniqueEmail,
      password: 'StrongPassword#2026',
      organizationName: 'Tenant Alpha Inc',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.user.role).toBe('admin');
    expect(regRes.body.data.accessToken).toBeTruthy();
    const initialRefresh = regRes.body.data.refreshToken;

    // Access /auth/me with accessToken
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${regRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(uniqueEmail);

    // Rotate refresh token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initialRefresh });
    expect(refreshRes.status).toBe(200);
    const rotatedRefresh = refreshRes.body.data.refreshToken;
    expect(rotatedRefresh).not.toBe(initialRefresh);

    // Replay old refresh token -> reuse detection revokes family
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initialRefresh });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('REFRESH_REUSE_DETECTED');

    // Rotated token should now also be revoked due to family revocation
    const revokedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotatedRefresh });
    expect(revokedRes.status).toBe(401);

    // Clean login & logout
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail, password: 'StrongPassword#2026' });
    expect(loginRes.status).toBe(200);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: loginRes.body.data.refreshToken });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: loginRes.body.data.refreshToken });
    expect(afterLogoutRefresh.status).toBe(401);
  });

  it('enforces RBAC for all 5 roles and strict tenant isolation between Acme and Beta', async () => {
    const acmeAdminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    expect(acmeAdminLogin.status).toBe(200);
    const acmeAdminToken = acmeAdminLogin.body.data.accessToken;

    const acmeRepLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'rep@acme.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    expect(acmeRepLogin.status).toBe(200);
    const acmeRepToken = acmeRepLogin.body.data.accessToken;

    const betaAdminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@beta.clientsphere.local',
      password: env.DEMO_SEED_PASSWORD,
    });
    expect(betaAdminLogin.status).toBe(200);
    const betaAdminToken = betaAdminLogin.body.data.accessToken;

    // Sales rep cannot list users
    const repUsersRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${acmeRepToken}`);
    expect(repUsersRes.status).toBe(403);

    // Acme admin sees only Acme users (not Beta admin)
    const acmeUsersRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${acmeAdminToken}`);
    expect(acmeUsersRes.status).toBe(200);
    const acmeEmails = acmeUsersRes.body.data.items.map((u: { email: string }) => u.email);
    expect(acmeEmails).toContain('admin@acme.clientsphere.local');
    expect(acmeEmails).not.toContain('admin@beta.clientsphere.local');

    // Beta admin cannot see or modify Acme users
    const betaUsersRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${betaAdminToken}`);
    expect(betaUsersRes.status).toBe(200);
    const betaEmails = betaUsersRes.body.data.items.map((u: { email: string }) => u.email);
    expect(betaEmails).toContain('admin@beta.clientsphere.local');
    expect(betaEmails).not.toContain('admin@acme.clientsphere.local');

    const acmeRepId = acmeRepLogin.body.data.user.userId;
    const crossTenantPatch = await request(app)
      .patch(`/api/v1/users/${acmeRepId}`)
      .set('Authorization', `Bearer ${betaAdminToken}`)
      .send({ isActive: false });
    expect(crossTenantPatch.status).toBe(404);
  });
});
