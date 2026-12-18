import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';
import { query, withTransaction } from '../db/pool';
import { AuthUser, UserRole } from '../types/auth';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';
import {
  hashToken,
  parseDurationMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt';

interface DbUser {
  id: string;
  organization_id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  organization_name: string;
  organization_slug: string;
}

interface RefreshTokenRow {
  id: string;
  user_id: string;
  organization_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export interface AuthTokensResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const suffix = uuidv4().slice(0, 6);
  return `${base || 'org'}-${suffix}`;
}

export async function registerUser(input: {
  fullName: string;
  email: string;
  password: string;
  organizationName: string;
  userAgent?: string;
  ipAddress?: string;
}): Promise<AuthTokensResponse> {
  const existing = await query<{ id: string }>(
    'SELECT id FROM users WHERE email = $1',
    [input.email]
  );
  if (existing.rows.length > 0) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);
  const orgSlug = slugifyOrgName(input.organizationName);
  const refreshMs = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN);
  const expiresAt = new Date(Date.now() + refreshMs);

  return withTransaction(async (client) => {
    const orgRes = await client.query<{ id: string; name: string; slug: string }>(
      `INSERT INTO organizations (name, slug)
       VALUES ($1, $2)
       RETURNING id, name, slug`,
      [input.organizationName, orgSlug]
    );
    const org = orgRes.rows[0];

    const userRes = await client.query<{
      id: string;
      organization_id: string;
      email: string;
      full_name: string;
      role: UserRole;
    }>(
      `INSERT INTO users (organization_id, email, password_hash, full_name, role, last_login_at)
       VALUES ($1, $2, $3, $4, 'admin', NOW())
       RETURNING id, organization_id, email, full_name, role`,
      [org.id, input.email, passwordHash, input.fullName]
    );
    const user = userRes.rows[0];

    const familyId = uuidv4();
    const tokenId = uuidv4();
    const refreshToken = signRefreshToken({
      userId: user.id,
      organizationId: org.id,
      familyId,
      jti: tokenId,
    });

    await client.query(
      `INSERT INTO refresh_tokens (id, user_id, organization_id, token_hash, family_id, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        tokenId,
        user.id,
        org.id,
        hashToken(refreshToken),
        familyId,
        expiresAt,
        input.userAgent ?? null,
        input.ipAddress ?? null,
      ]
    );

    const accessToken = signAccessToken({
      userId: user.id,
      organizationId: org.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        userId: user.id,
        organizationId: org.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        organizationName: org.name,
        organizationSlug: org.slug,
      },
      accessToken,
      refreshToken,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    };
  });
}

export async function loginUser(input: {
  email: string;
  password: string;
  userAgent?: string;
  ipAddress?: string;
}): Promise<AuthTokensResponse> {
  const result = await query<DbUser>(
    `SELECT u.id, u.organization_id, u.email, u.password_hash, u.full_name, u.role, u.is_active,
            o.name AS organization_name, o.slug AS organization_slug
     FROM users u
     JOIN organizations o ON o.id = u.organization_id
     WHERE u.email = $1`,
    [input.email]
  );

  const user = result.rows[0];
  if (!user) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(input.password, user.password_hash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (!user.is_active) {
    throw new UnauthorizedError('User account has been deactivated', 'ACCOUNT_DISABLED');
  }

  const familyId = uuidv4();
  const tokenId = uuidv4();
  const refreshMs = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN);
  const expiresAt = new Date(Date.now() + refreshMs);

  const refreshToken = signRefreshToken({
    userId: user.id,
    organizationId: user.organization_id,
    familyId,
    jti: tokenId,
  });

  await withTransaction(async (client) => {
    await client.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    await client.query(
      `INSERT INTO refresh_tokens (id, user_id, organization_id, token_hash, family_id, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        tokenId,
        user.id,
        user.organization_id,
        hashToken(refreshToken),
        familyId,
        expiresAt,
        input.userAgent ?? null,
        input.ipAddress ?? null,
      ]
    );
  });

  const accessToken = signAccessToken({
    userId: user.id,
    organizationId: user.organization_id,
    email: user.email,
    role: user.role,
  });

  return {
    user: {
      userId: user.id,
      organizationId: user.organization_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      organizationName: user.organization_name,
      organizationSlug: user.organization_slug,
    },
    accessToken,
    refreshToken,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  };
}

export async function rotateRefreshToken(input: {
  rawRefreshToken: string;
  userAgent?: string;
  ipAddress?: string;
}): Promise<AuthTokensResponse> {
  let payload;
  try {
    payload = verifyRefreshToken(input.rawRefreshToken);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token', 'REFRESH_EXPIRED');
  }

  const tokenHash = hashToken(input.rawRefreshToken);
  const tokenRes = await query<RefreshTokenRow>(
    `SELECT id, user_id, organization_id, family_id, expires_at, revoked_at
     FROM refresh_tokens
     WHERE token_hash = $1`,
    [tokenHash]
  );

  const stored = tokenRes.rows[0];
  if (!stored) {
    throw new UnauthorizedError('Refresh token not recognized', 'REFRESH_INVALID');
  }

  // Token reuse detection: if a previously rotated/revoked token is replayed, revoke the entire family
  if (stored.revoked_at !== null) {
    await query(
      `UPDATE refresh_tokens
       SET revoked_at = COALESCE(revoked_at, NOW())
       WHERE family_id = $1 AND user_id = $2`,
      [stored.family_id, stored.user_id]
    );
    throw new UnauthorizedError(
      'Refresh token reuse detected. Session family revoked.',
      'REFRESH_REUSE_DETECTED'
    );
  }

  if (new Date(stored.expires_at).getTime() <= Date.now()) {
    throw new UnauthorizedError('Refresh token has expired', 'REFRESH_EXPIRED');
  }

  const userRes = await query<DbUser>(
    `SELECT u.id, u.organization_id, u.email, u.password_hash, u.full_name, u.role, u.is_active,
            o.name AS organization_name, o.slug AS organization_slug
     FROM users u
     JOIN organizations o ON o.id = u.organization_id
     WHERE u.id = $1 AND u.organization_id = $2`,
    [payload.sub, payload.orgId]
  );
  const user = userRes.rows[0];
  if (!user || !user.is_active) {
    throw new UnauthorizedError('User account is inactive', 'ACCOUNT_DISABLED');
  }

  const newTokenId = uuidv4();
  const refreshMs = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN);
  const expiresAt = new Date(Date.now() + refreshMs);

  const newRefreshToken = signRefreshToken({
    userId: user.id,
    organizationId: user.organization_id,
    familyId: stored.family_id,
    jti: newTokenId,
  });

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO refresh_tokens (id, user_id, organization_id, token_hash, family_id, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        newTokenId,
        user.id,
        user.organization_id,
        hashToken(newRefreshToken),
        stored.family_id,
        expiresAt,
        input.userAgent ?? null,
        input.ipAddress ?? null,
      ]
    );

    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW(), replaced_by_token_id = $1
       WHERE id = $2`,
      [newTokenId, stored.id]
    );
  });

  const accessToken = signAccessToken({
    userId: user.id,
    organizationId: user.organization_id,
    email: user.email,
    role: user.role,
  });

  return {
    user: {
      userId: user.id,
      organizationId: user.organization_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      organizationName: user.organization_name,
      organizationSlug: user.organization_slug,
    },
    accessToken,
    refreshToken: newRefreshToken,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  };
}

export async function revokeRefreshToken(rawRefreshToken: string): Promise<void> {
  const tokenHash = hashToken(rawRefreshToken);
  await query(
    `UPDATE refresh_tokens
     SET revoked_at = COALESCE(revoked_at, NOW())
     WHERE token_hash = $1`,
    [tokenHash]
  );
}

export async function listOrganizationUsers(params: {
  organizationId: string;
  page: number;
  limit: number;
  role?: UserRole;
  search?: string;
}) {
  const conditions: string[] = ['organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.role) {
    conditions.push(`role = $${idx++}`);
    values.push(params.role);
  }
  if (params.search) {
    conditions.push(`(full_name ILIKE $${idx} OR email ILIKE $${idx})`);
    values.push(`%${params.search}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM users WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const rowsRes = await query(
    `SELECT id, organization_id, email, full_name, role, is_active, last_login_at, created_at
     FROM users
     WHERE ${where}
     ORDER BY created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: rowsRes.rows,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function createOrganizationUser(params: {
  organizationId: string;
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
}) {
  const existing = await query<{ id: string }>(
    'SELECT id FROM users WHERE email = $1',
    [params.email]
  );
  if (existing.rows.length > 0) {
    throw new ConflictError('A user with this email already exists');
  }

  const passwordHash = await bcrypt.hash(params.password, env.BCRYPT_ROUNDS);
  const res = await query(
    `INSERT INTO users (organization_id, email, password_hash, full_name, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, organization_id, email, full_name, role, is_active, created_at`,
    [params.organizationId, params.email, passwordHash, params.fullName, params.role]
  );
  return res.rows[0];
}

export async function updateOrganizationUser(params: {
  organizationId: string;
  targetUserId: string;
  fullName?: string;
  role?: UserRole;
  isActive?: boolean;
}) {
  const existing = await query<{ id: string }>(
    'SELECT id FROM users WHERE id = $1 AND organization_id = $2',
    [params.targetUserId, params.organizationId]
  );
  if (existing.rows.length === 0) {
    throw new NotFoundError('User not found in your organization');
  }

  const updates: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (params.fullName !== undefined) {
    updates.push(`full_name = $${idx++}`);
    values.push(params.fullName);
  }
  if (params.role !== undefined) {
    updates.push(`role = $${idx++}`);
    values.push(params.role);
  }
  if (params.isActive !== undefined) {
    updates.push(`is_active = $${idx++}`);
    values.push(params.isActive);
  }

  if (updates.length === 0) {
    const res = await query(
      `SELECT id, organization_id, email, full_name, role, is_active, created_at
       FROM users WHERE id = $1 AND organization_id = $2`,
      [params.targetUserId, params.organizationId]
    );
    return res.rows[0];
  }

  updates.push('updated_at = NOW()');
  values.push(params.targetUserId, params.organizationId);

  const res = await query(
    `UPDATE users
     SET ${updates.join(', ')}
     WHERE id = $${idx++} AND organization_id = $${idx++}
     RETURNING id, organization_id, email, full_name, role, is_active, updated_at`,
    values
  );
  return res.rows[0];
}
