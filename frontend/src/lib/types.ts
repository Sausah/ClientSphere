export type UserRole = 'admin' | 'sales_manager' | 'sales_rep' | 'marketing' | 'support';

export interface AuthUser {
  userId: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationName?: string;
  organizationSlug?: string;
}

export interface OrganizationUser {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
