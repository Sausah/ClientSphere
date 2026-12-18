import { query, withTransaction } from '../db/pool';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { buildPaginationMeta } from '../utils/pagination';
import { ensureDefaultPipeline } from './pipelines.service';

export function computeBaseLeadScore(lead: {
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  source?: string;
  estimatedValue?: number;
}): number {
  let score = 15;
  if (lead.email) score += 15;
  if (lead.phone) score += 10;
  if (lead.companyName) score += 10;
  if (lead.jobTitle) {
    const title = lead.jobTitle.toLowerCase();
    if (/(vp|vice president|chief|cxo|ceo|cto|cfo|director|head)/.test(title)) {
      score += 25;
    } else if (/(manager|lead|principal)/.test(title)) {
      score += 15;
    } else {
      score += 8;
    }
  }
  if (lead.source === 'referral' || lead.source === 'partner') score += 15;
  else if (lead.source === 'website') score += 10;
  if ((lead.estimatedValue ?? 0) >= 25000) score += 10;
  return Math.min(100, Math.max(0, score));
}

export async function listLeads(params: {
  organizationId: string;
  page: number;
  limit: number;
  search?: string;
  status?: string;
  source?: string;
  minScore?: number;
}) {
  const conditions = ['l.organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.search) {
    conditions.push(
      `(l.first_name ILIKE $${idx} OR l.last_name ILIKE $${idx} OR l.email ILIKE $${idx} OR l.company_name ILIKE $${idx})`
    );
    values.push(`%${params.search}%`);
    idx++;
  }
  if (params.status) {
    conditions.push(`l.status = $${idx++}`);
    values.push(params.status);
  }
  if (params.source) {
    conditions.push(`l.source = $${idx++}`);
    values.push(params.source);
  }
  if (params.minScore !== undefined) {
    conditions.push(`l.score >= $${idx++}`);
    values.push(params.minScore);
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM leads l WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT l.*, u.full_name AS owner_name
     FROM leads l
     LEFT JOIN users u ON u.id = l.owner_id
     WHERE ${where}
     ORDER BY l.score DESC, l.created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getLeadById(organizationId: string, id: string) {
  const res = await query(
    `SELECT l.*, u.full_name AS owner_name
     FROM leads l
     LEFT JOIN users u ON u.id = l.owner_id
     WHERE l.id = $1 AND l.organization_id = $2`,
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Lead not found');
  return res.rows[0];
}

export async function createLead(
  organizationId: string,
  actorId: string,
  data: {
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    companyName?: string | null;
    jobTitle?: string | null;
    source: string;
    status: string;
    score?: number;
    estimatedValue: number;
    notes?: string | null;
    ownerId?: string | null;
  }
) {
  const score = data.score ?? computeBaseLeadScore(data);
  const res = await query(
    `INSERT INTO leads (
       organization_id, first_name, last_name, email, phone, company_name, job_title,
       source, status, score, estimated_value, notes, owner_id, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [
      organizationId,
      data.firstName,
      data.lastName,
      data.email ?? null,
      data.phone ?? null,
      data.companyName ?? null,
      data.jobTitle ?? null,
      data.source,
      data.status,
      score,
      data.estimatedValue,
      data.notes ?? null,
      data.ownerId ?? actorId,
      actorId,
    ]
  );
  return res.rows[0];
}

export async function updateLead(
  organizationId: string,
  id: string,
  data: Record<string, unknown>
) {
  const columnMap: Record<string, string> = {
    firstName: 'first_name',
    lastName: 'last_name',
    email: 'email',
    phone: 'phone',
    companyName: 'company_name',
    jobTitle: 'job_title',
    source: 'source',
    status: 'status',
    score: 'score',
    estimatedValue: 'estimated_value',
    notes: 'notes',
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

  if (updates.length === 0) return getLeadById(organizationId, id);

  updates.push('updated_at = NOW()');
  values.push(id, organizationId);

  const res = await query(
    `UPDATE leads SET ${updates.join(', ')}
     WHERE id = $${idx++} AND organization_id = $${idx++}
     RETURNING *`,
    values
  );
  if (!res.rows[0]) throw new NotFoundError('Lead not found');
  return res.rows[0];
}

export async function convertLead(params: {
  organizationId: string;
  actorId: string;
  leadId: string;
  createOpportunity: boolean;
  opportunityName?: string;
  opportunityAmount?: number;
  expectedCloseDate?: string | null;
  pipelineId?: string;
}) {
  return withTransaction(async (client) => {
    const leadRes = await client.query(
      'SELECT * FROM leads WHERE id = $1 AND organization_id = $2 FOR UPDATE',
      [params.leadId, params.organizationId]
    );
    const lead = leadRes.rows[0];
    if (!lead) throw new NotFoundError('Lead not found');
    if (lead.status === 'converted') {
      throw new BadRequestError('Lead has already been converted');
    }

    let company = null;
    if (lead.company_name) {
      const existingComp = await client.query(
        `SELECT * FROM companies WHERE organization_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
        [params.organizationId, lead.company_name]
      );
      if (existingComp.rows[0]) {
        company = existingComp.rows[0];
      } else {
        const compRes = await client.query(
          `INSERT INTO companies (organization_id, name, owner_id, created_by)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [params.organizationId, lead.company_name, lead.owner_id ?? params.actorId, params.actorId]
        );
        company = compRes.rows[0];
      }
    }

    const contactRes = await client.query(
      `INSERT INTO contacts (
         organization_id, first_name, last_name, email, phone, job_title, owner_id, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        params.organizationId,
        lead.first_name,
        lead.last_name,
        lead.email,
        lead.phone,
        lead.job_title,
        lead.owner_id ?? params.actorId,
        params.actorId,
      ]
    );
    const contact = contactRes.rows[0];

    if (company) {
      await client.query(
        `INSERT INTO contact_company_roles (organization_id, contact_id, company_id, role_title, is_primary)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (organization_id, contact_id, company_id) DO NOTHING`,
        [params.organizationId, contact.id, company.id, lead.job_title || 'Primary Contact']
      );
    }

    let opportunity = null;
    if (params.createOpportunity) {
      const defaultPipe = await ensureDefaultPipeline(params.organizationId, client);
      const pipelineId = params.pipelineId || defaultPipe.pipelineId;
      const stageRes = await client.query(
        `SELECT * FROM pipeline_stages
         WHERE pipeline_id = $1 AND organization_id = $2
         ORDER BY position ASC LIMIT 1`,
        [pipelineId, params.organizationId]
      );
      const stage = stageRes.rows[0];
      const oppName =
        params.opportunityName ||
        `${lead.company_name || `${lead.first_name} ${lead.last_name}`} - Expansion Deal`;
      const amount = params.opportunityAmount ?? Number(lead.estimated_value || 0);

      const oppRes = await client.query(
        `INSERT INTO opportunities (
           organization_id, name, company_id, primary_contact_id, pipeline_id, stage_id,
           owner_id, amount, probability, expected_close_date, status, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'open', $11)
         RETURNING *`,
        [
          params.organizationId,
          oppName,
          company?.id ?? null,
          contact.id,
          pipelineId,
          stage.id,
          lead.owner_id ?? params.actorId,
          amount,
          stage.probability,
          params.expectedCloseDate ?? null,
          params.actorId,
        ]
      );
      opportunity = oppRes.rows[0];

      const ownerId = lead.owner_id ?? params.actorId;
      await client.query(
        `INSERT INTO opportunity_teams (organization_id, opportunity_id, user_id, team_role, split_percentage)
         VALUES ($1, $2, $3, 'owner', 100)
         ON CONFLICT DO NOTHING`,
        [params.organizationId, opportunity.id, ownerId]
      );
    }

    const updatedLeadRes = await client.query(
      `UPDATE leads
       SET status = 'converted',
           converted_contact_id = $1,
           converted_company_id = $2,
           converted_opportunity_id = $3,
           converted_at = NOW(),
           updated_at = NOW()
       WHERE id = $4 AND organization_id = $5
       RETURNING *`,
      [
        contact.id,
        company?.id ?? null,
        opportunity?.id ?? null,
        lead.id,
        params.organizationId,
      ]
    );

    return {
      lead: updatedLeadRes.rows[0],
      company,
      contact,
      opportunity,
    };
  });
}

export async function deleteLead(organizationId: string, id: string) {
  const res = await query(
    'DELETE FROM leads WHERE id = $1 AND organization_id = $2 RETURNING id',
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Lead not found');
}
