import { query, withTransaction } from '../db/pool';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { buildPaginationMeta } from '../utils/pagination';
import { ensureDefaultPipeline } from './pipelines.service';

export async function listOpportunities(params: {
  organizationId: string;
  page: number;
  limit: number;
  search?: string;
  pipelineId?: string;
  stageId?: string;
  status?: string;
}) {
  const conditions = ['o.organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.search) {
    conditions.push(`(o.name ILIKE $${idx} OR c.name ILIKE $${idx})`);
    values.push(`%${params.search}%`);
    idx++;
  }
  if (params.pipelineId) {
    conditions.push(`o.pipeline_id = $${idx++}`);
    values.push(params.pipelineId);
  }
  if (params.stageId) {
    conditions.push(`o.stage_id = $${idx++}`);
    values.push(params.stageId);
  }
  if (params.status) {
    conditions.push(`o.status = $${idx++}`);
    values.push(params.status);
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM opportunities o
     LEFT JOIN companies c ON c.id = o.company_id
     WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT o.*, c.name AS company_name,
            ps.name AS stage_name, ps.color AS stage_color,
            p.name AS pipeline_name,
            u.full_name AS owner_name,
            COALESCE(
              (SELECT json_agg(json_build_object(
                'userId', ot.user_id,
                'fullName', tu.full_name,
                'teamRole', ot.team_role,
                'splitPercentage', ot.split_percentage
              ))
              FROM opportunity_teams ot
              JOIN users tu ON tu.id = ot.user_id
              WHERE ot.opportunity_id = o.id AND ot.organization_id = o.organization_id),
              '[]'::json
            ) AS team
     FROM opportunities o
     LEFT JOIN companies c ON c.id = o.company_id
     JOIN pipeline_stages ps ON ps.id = o.stage_id
     JOIN pipelines p ON p.id = o.pipeline_id
     LEFT JOIN users u ON u.id = o.owner_id
     WHERE ${where}
     ORDER BY o.updated_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function getOpportunityById(organizationId: string, id: string) {
  const res = await query(
    `SELECT o.*, c.name AS company_name,
            ct.first_name || ' ' || ct.last_name AS primary_contact_name,
            ps.name AS stage_name, ps.color AS stage_color,
            p.name AS pipeline_name,
            u.full_name AS owner_name
     FROM opportunities o
     LEFT JOIN companies c ON c.id = o.company_id
     LEFT JOIN contacts ct ON ct.id = o.primary_contact_id
     JOIN pipeline_stages ps ON ps.id = o.stage_id
     JOIN pipelines p ON p.id = o.pipeline_id
     LEFT JOIN users u ON u.id = o.owner_id
     WHERE o.id = $1 AND o.organization_id = $2`,
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Opportunity not found');

  const teamRes = await query(
    `SELECT ot.*, u.full_name, u.email, u.role AS user_role
     FROM opportunity_teams ot
     JOIN users u ON u.id = ot.user_id
     WHERE ot.opportunity_id = $1 AND ot.organization_id = $2
     ORDER BY ot.created_at ASC`,
    [id, organizationId]
  );

  return { ...res.rows[0], team: teamRes.rows };
}

export async function createOpportunity(
  organizationId: string,
  actorId: string,
  data: {
    name: string;
    companyId?: string | null;
    primaryContactId?: string | null;
    pipelineId?: string;
    stageId?: string;
    ownerId?: string | null;
    amount: number;
    currency: string;
    probability?: number;
    expectedCloseDate?: string | null;
    description?: string | null;
  }
) {
  return withTransaction(async (client) => {
    const defaultPipe = await ensureDefaultPipeline(organizationId, client);
    const pipelineId = data.pipelineId || defaultPipe.pipelineId;

    let stageRow;
    if (data.stageId) {
      const stRes = await client.query(
        'SELECT * FROM pipeline_stages WHERE id = $1 AND pipeline_id = $2 AND organization_id = $3',
        [data.stageId, pipelineId, organizationId]
      );
      stageRow = stRes.rows[0];
      if (!stageRow) throw new BadRequestError('Invalid stageId for pipeline');
    } else {
      const stRes = await client.query(
        'SELECT * FROM pipeline_stages WHERE pipeline_id = $1 AND organization_id = $2 ORDER BY position ASC LIMIT 1',
        [pipelineId, organizationId]
      );
      stageRow = stRes.rows[0];
    }

    const ownerId = data.ownerId ?? actorId;
    const status = stageRow.is_closed_won ? 'won' : stageRow.is_closed_lost ? 'lost' : 'open';
    const probability = data.probability ?? stageRow.probability;

    const oppRes = await client.query(
      `INSERT INTO opportunities (
         organization_id, name, company_id, primary_contact_id, pipeline_id, stage_id,
         owner_id, amount, currency, probability, expected_close_date, status, description,
         closed_at, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        organizationId,
        data.name,
        data.companyId ?? null,
        data.primaryContactId ?? null,
        pipelineId,
        stageRow.id,
        ownerId,
        data.amount,
        data.currency.toUpperCase(),
        probability,
        data.expectedCloseDate ?? null,
        status,
        data.description ?? null,
        status === 'open' ? null : new Date(),
        actorId,
      ]
    );
    const opp = oppRes.rows[0];

    if (ownerId) {
      await client.query(
        `INSERT INTO opportunity_teams (organization_id, opportunity_id, user_id, team_role, split_percentage)
         VALUES ($1, $2, $3, 'owner', 100)
         ON CONFLICT (organization_id, opportunity_id, user_id) DO NOTHING`,
        [organizationId, opp.id, ownerId]
      );
    }

    return opp;
  });
}

export async function updateOpportunity(
  organizationId: string,
  id: string,
  data: Record<string, unknown>
) {
  const columnMap: Record<string, string> = {
    name: 'name',
    companyId: 'company_id',
    primaryContactId: 'primary_contact_id',
    ownerId: 'owner_id',
    amount: 'amount',
    currency: 'currency',
    probability: 'probability',
    expectedCloseDate: 'expected_close_date',
    status: 'status',
    lossReason: 'loss_reason',
    description: 'description',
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

  if (updates.length === 0) return getOpportunityById(organizationId, id);

  updates.push('updated_at = NOW()');
  values.push(id, organizationId);

  const res = await query(
    `UPDATE opportunities SET ${updates.join(', ')}
     WHERE id = $${idx++} AND organization_id = $${idx++}
     RETURNING *`,
    values
  );
  if (!res.rows[0]) throw new NotFoundError('Opportunity not found');
  return res.rows[0];
}

export async function moveOpportunityStage(params: {
  organizationId: string;
  opportunityId: string;
  stageId: string;
  lossReason?: string | null;
}) {
  return withTransaction(async (client) => {
    const oppRes = await client.query(
      'SELECT * FROM opportunities WHERE id = $1 AND organization_id = $2 FOR UPDATE',
      [params.opportunityId, params.organizationId]
    );
    const opp = oppRes.rows[0];
    if (!opp) throw new NotFoundError('Opportunity not found');

    const stageRes = await client.query(
      `SELECT * FROM pipeline_stages
       WHERE id = $1 AND pipeline_id = $2 AND organization_id = $3`,
      [params.stageId, opp.pipeline_id, params.organizationId]
    );
    const stage = stageRes.rows[0];
    if (!stage) throw new BadRequestError('Target stage does not belong to this pipeline');

    const nextStatus = stage.is_closed_won ? 'won' : stage.is_closed_lost ? 'lost' : 'open';
    const closedAt = nextStatus === 'open' ? null : new Date();

    const updatedRes = await client.query(
      `UPDATE opportunities
       SET stage_id = $1,
           probability = $2,
           status = $3,
           closed_at = $4,
           loss_reason = COALESCE($5, loss_reason),
           updated_at = NOW()
       WHERE id = $6 AND organization_id = $7
       RETURNING *`,
      [
        stage.id,
        stage.probability,
        nextStatus,
        closedAt,
        params.lossReason ?? null,
        params.opportunityId,
        params.organizationId,
      ]
    );

    return {
      opportunity: updatedRes.rows[0],
      previousStageId: opp.stage_id,
      newStage: stage,
    };
  });
}

export async function addOpportunityTeamMember(params: {
  organizationId: string;
  opportunityId: string;
  userId: string;
  teamRole: string;
  splitPercentage: number;
}) {
  const oppCheck = await query(
    'SELECT id FROM opportunities WHERE id = $1 AND organization_id = $2',
    [params.opportunityId, params.organizationId]
  );
  if (oppCheck.rows.length === 0) throw new NotFoundError('Opportunity not found');

  const userCheck = await query(
    'SELECT id FROM users WHERE id = $1 AND organization_id = $2',
    [params.userId, params.organizationId]
  );
  if (userCheck.rows.length === 0) throw new NotFoundError('User not found in organization');

  const res = await query(
    `INSERT INTO opportunity_teams (organization_id, opportunity_id, user_id, team_role, split_percentage)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (organization_id, opportunity_id, user_id) DO UPDATE
     SET team_role = EXCLUDED.team_role, split_percentage = EXCLUDED.split_percentage
     RETURNING *`,
    [
      params.organizationId,
      params.opportunityId,
      params.userId,
      params.teamRole,
      params.splitPercentage,
    ]
  );
  return res.rows[0];
}

export async function removeOpportunityTeamMember(
  organizationId: string,
  opportunityId: string,
  userId: string
) {
  const res = await query(
    `DELETE FROM opportunity_teams
     WHERE organization_id = $1 AND opportunity_id = $2 AND user_id = $3
     RETURNING id`,
    [organizationId, opportunityId, userId]
  );
  if (!res.rows[0]) throw new NotFoundError('Team member assignment not found');
}

export async function deleteOpportunity(organizationId: string, id: string) {
  const res = await query(
    'DELETE FROM opportunities WHERE id = $1 AND organization_id = $2 RETURNING id',
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Opportunity not found');
}
