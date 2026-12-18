import { NextFunction, Request, Response } from 'express';
import { query } from '../db/pool';
import { UserRole } from '../types/auth';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../utils/jwt';

interface UserRow {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  organization_name: string;
  organization_slug: string;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Access token is required');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Access token is invalid or expired', 'TOKEN_EXPIRED');
    }

    const result = await query<UserRow>(
      `SELECT u.id, u.organization_id, u.email, u.full_name, u.role, u.is_active,
              o.name AS organization_name, o.slug AS organization_slug
       FROM users u
       JOIN organizations o ON o.id = u.organization_id
       WHERE u.id = $1 AND u.organization_id = $2`,
      [payload.sub, payload.orgId]
    );

    const user = result.rows[0];
    if (!user || !user.is_active) {
      throw new UnauthorizedError('User account is inactive or does not exist');
    }

    req.user = {
      userId: user.id,
      organizationId: user.organization_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      organizationName: user.organization_name,
      organizationSlug: user.organization_slug,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new ForbiddenError(
          `Role '${req.user.role}' is not permitted to perform this action`
        )
      );
      return;
    }
    next();
  };
}
