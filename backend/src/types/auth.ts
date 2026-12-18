export const USER_ROLES = [
  'admin',
  'sales_manager',
  'sales_rep',
  'marketing',
  'support',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface AuthUser {
  userId: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationName?: string;
  organizationSlug?: string;
}

export interface AccessTokenPayload {
  sub: string;
  orgId: string;
  email: string;
  role: UserRole;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  orgId: string;
  familyId: string;
  jti: string;
  type: 'refresh';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
