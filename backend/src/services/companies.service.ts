import { query } from '../db/pool';
import { NotFoundError } from '../utils/errors';
import { buildPaginationMeta } from '../utils/pagination';

export async function listCompanies(params: {
  organizationId: string;
  page: number;
  limit: number;
  search?: string;
  industry?: string;
}) {
  const conditions = ['c.organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.search) {
    conditions.push(`(c.name ILIKE $${idx} OR c.domain ILIKE $${idx})`);
    values.push(`%${params.search}%`);
    idx++;
  }
  if (params.industry) {
    conditions.push(`c.industry ILIKE $${idx}`);
    values.push(`%${params.industry}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM companies c WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT c.*, u.full_name AS owner_name,
            (SELECT COUNT(*)::int FROM contact_company_roles ccr WHERE ccr.company_id = c.id) AS contact_count,
            (SELECT COUNT(*)::int FROM opportunities o WHERE o.company_id = c.id) AS opportunity_count
     FROM companies c
     LEFT JOIN users u ON u.id = c.owner_id
     WHERE ${where}
     ORDER BY c.created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getCompanyById(organizationId: string, id: string) {
  const res = await query(
    `SELECT c.*, u.full_name AS owner_name
     FROM companies c
     LEFT JOIN users u ON u.id = c.owner_id
     WHERE c.id = $1 AND c.organization_id = $2`,
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Company not found');

  const contactsRes = await query(
    `SELECT ct.id, ct.first_name, ct.last_name, ct.email, ct.job_title, ccr.role_title, ccr.is_primary
     FROM contact_company_roles ccr
     JOIN contacts ct ON ct.id = ccr.contact_id
     WHERE ccr.company_id = $1 AND ccr.organization_id = $2
     ORDER BY ccr.is_primary DESC, ct.last_name ASC`,
    [id, organizationId]
  );

  return { ...res.rows[0], contacts: contactsRes.rows };
}

export async function createCompany(
  organizationId: string,
  actorId: string,
  data: {
    name: string;
    domain?: string | null;
    industry?: string | null;
    employeeCount?: number | null;
    annualRevenue?: number | null;
    website?: string | null;
    phone?: string | null;
    address?: string | null;
    ownerId?: string | null;
  }
) {
  const res = await query(
    `INSERT INTO companies (
       organization_id, name, domain, industry, employee_count, annual_revenue,
       website, phone, address, owner_id, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      organizationId,
      data.name,
      data.domain ?? null,
      data.industry ?? null,
      data.employeeCount ?? null,
      data.annualRevenue ?? null,
      data.website ?? null,
      data.phone ?? null,
      data.address ?? null,
      data.ownerId ?? actorId,
      actorId,
    ]
  );
  return res.rows[0];
}

export async function updateCompany(
  organizationId: string,
  id: string,
  data: Record<string, unknown>
) {
  const columnMap: Record<string, string> = {
    name: 'name',
    domain: 'domain',
    industry: 'industry',
    employeeCount: 'employee_count',
    annualRevenue: 'annual_revenue',
    website: 'website',
    phone: 'phone',
    address: 'address',
    ownerId: 'owner_id',
  };

  const updates: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  for (const [key, col] of Object.entries(columnMap)) {
    if (data[key] !== undefined) {
      updates.push(`${col} = $${idx++}`);
      values.push(data[key]);
    }
  }

  if (updates.length === 0) return getCompanyById(organizationId, id);

  updates.push('updated_at = NOW()');
  values.push(id, organizationId);

  const res = await query(
    `UPDATE companies SET ${updates.join(', ')}
     WHERE id = $${idx++} AND organization_id = $${idx++}
     RETURNING *`,
    values
  );
  if (!res.rows[0]) throw new NotFoundError('Company not found');
  return res.rows[0];
}

export async function deleteCompany(organizationId: string, id: string) {
  const res = await query(
    'DELETE FROM companies WHERE id = $1 AND organization_id = $2 RETURNING id',
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Company not found');
}
