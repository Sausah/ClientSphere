import { query, withTransaction } from '../db/pool';
import { NotFoundError } from '../utils/errors';
import { buildPaginationMeta } from '../utils/pagination';

export async function listContacts(params: {
  organizationId: string;
  page: number;
  limit: number;
  search?: string;
  status?: string;
  companyId?: string;
}) {
  const conditions = ['ct.organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.search) {
    conditions.push(
      `(ct.first_name ILIKE $${idx} OR ct.last_name ILIKE $${idx} OR ct.email ILIKE $${idx})`
    );
    values.push(`%${params.search}%`);
    idx++;
  }
  if (params.status) {
    conditions.push(`ct.status = $${idx++}`);
    values.push(params.status);
  }
  if (params.companyId) {
    conditions.push(
      `EXISTS (SELECT 1 FROM contact_company_roles ccr WHERE ccr.contact_id = ct.id AND ccr.company_id = $${idx++} AND ccr.organization_id = $1)`
    );
    values.push(params.companyId);
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM contacts ct WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT ct.*, u.full_name AS owner_name,
            COALESCE(
              (SELECT json_agg(json_build_object(
                'companyId', comp.id,
                'companyName', comp.name,
                'roleTitle', ccr.role_title,
                'isPrimary', ccr.is_primary
              ) ORDER BY ccr.is_primary DESC)
              FROM contact_company_roles ccr
              JOIN companies comp ON comp.id = ccr.company_id
              WHERE ccr.contact_id = ct.id AND ccr.organization_id = ct.organization_id),
              '[]'::json
            ) AS companies
     FROM contacts ct
     LEFT JOIN users u ON u.id = ct.owner_id
     WHERE ${where}
     ORDER BY ct.created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getContactById(organizationId: string, id: string) {
  const res = await query(
    `SELECT ct.*, u.full_name AS owner_name
     FROM contacts ct
     LEFT JOIN users u ON u.id = ct.owner_id
     WHERE ct.id = $1 AND ct.organization_id = $2`,
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Contact not found');

  const companiesRes = await query(
    `SELECT comp.id AS company_id, comp.name AS company_name, comp.domain,
            ccr.role_title, ccr.is_primary
     FROM contact_company_roles ccr
     JOIN companies comp ON comp.id = ccr.company_id
     WHERE ccr.contact_id = $1 AND ccr.organization_id = $2
     ORDER BY ccr.is_primary DESC, comp.name ASC`,
    [id, organizationId]
  );

  return { ...res.rows[0], companies: companiesRes.rows };
}

export async function createContact(
  organizationId: string,
  actorId: string,
  data: {
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    jobTitle?: string | null;
    department?: string | null;
    status?: string;
    ownerId?: string | null;
  }
) {
  const res = await query(
    `INSERT INTO contacts (
       organization_id, first_name, last_name, email, phone, job_title, department, status, owner_id, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      organizationId,
      data.firstName,
      data.lastName,
      data.email ?? null,
      data.phone ?? null,
      data.jobTitle ?? null,
      data.department ?? null,
      data.status ?? 'active',
      data.ownerId ?? actorId,
      actorId,
    ]
  );
  return res.rows[0];
}

export async function updateContact(
  organizationId: string,
  id: string,
  data: Record<string, unknown>
) {
  const columnMap: Record<string, string> = {
    firstName: 'first_name',
    lastName: 'last_name',
    email: 'email',
    phone: 'phone',
    jobTitle: 'job_title',
    department: 'department',
    status: 'status',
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

  if (updates.length === 0) return getContactById(organizationId, id);

  updates.push('updated_at = NOW()');
  values.push(id, organizationId);

  const res = await query(
    `UPDATE contacts SET ${updates.join(', ')}
     WHERE id = $${idx++} AND organization_id = $${idx++}
     RETURNING *`,
    values
  );
  if (!res.rows[0]) throw new NotFoundError('Contact not found');
  return res.rows[0];
}

export async function linkContactToCompany(params: {
  organizationId: string;
  contactId: string;
  companyId: string;
  roleTitle: string;
  isPrimary: boolean;
}) {
  return withTransaction(async (client) => {
    const contactCheck = await client.query(
      'SELECT id FROM contacts WHERE id = $1 AND organization_id = $2',
      [params.contactId, params.organizationId]
    );
    if (contactCheck.rows.length === 0) throw new NotFoundError('Contact not found');

    const companyCheck = await client.query(
      'SELECT id FROM companies WHERE id = $1 AND organization_id = $2',
      [params.companyId, params.organizationId]
    );
    if (companyCheck.rows.length === 0) throw new NotFoundError('Company not found');

    if (params.isPrimary) {
      await client.query(
        `UPDATE contact_company_roles SET is_primary = FALSE
         WHERE contact_id = $1 AND organization_id = $2`,
        [params.contactId, params.organizationId]
      );
    }

    const res = await client.query(
      `INSERT INTO contact_company_roles (organization_id, contact_id, company_id, role_title, is_primary)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (organization_id, contact_id, company_id) DO UPDATE
       SET role_title = EXCLUDED.role_title, is_primary = EXCLUDED.is_primary
       RETURNING *`,
      [
        params.organizationId,
        params.contactId,
        params.companyId,
        params.roleTitle,
        params.isPrimary,
      ]
    );
    return res.rows[0];
  });
}

export async function unlinkContactFromCompany(
  organizationId: string,
  contactId: string,
  companyId: string
) {
  const res = await query(
    `DELETE FROM contact_company_roles
     WHERE organization_id = $1 AND contact_id = $2 AND company_id = $3
     RETURNING id`,
    [organizationId, contactId, companyId]
  );
  if (!res.rows[0]) throw new NotFoundError('Company affiliation not found');
}

export async function deleteContact(organizationId: string, id: string) {
  const res = await query(
    'DELETE FROM contacts WHERE id = $1 AND organization_id = $2 RETURNING id',
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Contact not found');
}
