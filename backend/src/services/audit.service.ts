import { query } from '../db/pool';
import { buildPaginationMeta } from '../utils/pagination';

export async function recordAuditLog(params: {
  organizationId: string;
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
}): Promise<void> {
  await query(
    `INSERT INTO audit_logs (
       organization_id, actor_id, actor_email, action, entity_type, entity_id,
       before_state, after_state, ip_address
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
    [
      params.organizationId,
      params.actorId ?? null,
      params.actorEmail ?? null,
      params.action,
      params.entityType,
      params.entityId ?? null,
      params.beforeState !== undefined ? JSON.stringify(params.beforeState) : null,
      params.afterState !== undefined ? JSON.stringify(params.afterState) : null,
      params.ipAddress ?? null,
    ]
  );
}

export async function listAuditLogs(params: {
  organizationId: string;
  page: number;
  limit: number;
  entityType?: string;
  action?: string;
  search?: string;
}) {
  const conditions = ['organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.entityType) {
    conditions.push(`entity_type = $${idx++}`);
    values.push(params.entityType);
  }
  if (params.action) {
    conditions.push(`action ILIKE $${idx++}`);
    values.push(`%${params.action}%`);
  }
  if (params.search) {
    conditions.push(`(actor_email ILIKE $${idx} OR action ILIKE $${idx} OR entity_type ILIKE $${idx})`);
    values.push(`%${params.search}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM audit_logs WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT * FROM audit_logs
     WHERE ${where}
     ORDER BY created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}
