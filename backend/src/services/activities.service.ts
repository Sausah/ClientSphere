import { query } from '../db/pool';
import { buildPaginationMeta } from '../utils/pagination';

export async function listActivities(params: {
  organizationId: string;
  page: number;
  limit: number;
  entityType?: string;
  entityId?: string;
  activityType?: string;
  search?: string;
}) {
  const conditions = ['a.organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.entityType) {
    conditions.push(`a.entity_type = $${idx++}`);
    values.push(params.entityType);
  }
  if (params.entityId) {
    conditions.push(`a.entity_id = $${idx++}`);
    values.push(params.entityId);
  }
  if (params.activityType) {
    conditions.push(`a.activity_type = $${idx++}`);
    values.push(params.activityType);
  }
  if (params.search) {
    conditions.push(`(a.subject ILIKE $${idx} OR a.body ILIKE $${idx})`);
    values.push(`%${params.search}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM activities a WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT a.*, u.full_name AS created_by_name
     FROM activities a
     LEFT JOIN users u ON u.id = a.created_by
     WHERE ${where}
     ORDER BY a.occurred_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function createActivity(
  organizationId: string,
  actorId: string,
  data: {
    entityType: string;
    entityId: string;
    activityType: string;
    subject: string;
    body?: string | null;
    outcome?: string | null;
    durationMinutes?: number | null;
    occurredAt?: string;
  }
) {
  const res = await query(
    `INSERT INTO activities (
       organization_id, entity_type, entity_id, activity_type, subject, body, outcome,
       duration_minutes, occurred_at, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, NOW()), $10)
     RETURNING *`,
    [
      organizationId,
      data.entityType,
      data.entityId,
      data.activityType,
      data.subject,
      data.body ?? null,
      data.outcome ?? null,
      data.durationMinutes ?? null,
      data.occurredAt ?? null,
      actorId,
    ]
  );
  return res.rows[0];
}
