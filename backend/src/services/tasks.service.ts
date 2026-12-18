import { query, withTransaction } from '../db/pool';
import { NotFoundError } from '../utils/errors';
import { buildPaginationMeta } from '../utils/pagination';

export async function listTasks(params: {
  organizationId: string;
  page: number;
  limit: number;
  status?: string;
  priority?: string;
  assignedTo?: string;
  search?: string;
}) {
  const conditions = ['t.organization_id = $1'];
  const values: unknown[] = [params.organizationId];
  let idx = 2;

  if (params.status) {
    conditions.push(`t.status = $${idx++}`);
    values.push(params.status);
  }
  if (params.priority) {
    conditions.push(`t.priority = $${idx++}`);
    values.push(params.priority);
  }
  if (params.assignedTo) {
    conditions.push(`t.assigned_to = $${idx++}`);
    values.push(params.assignedTo);
  }
  if (params.search) {
    conditions.push(`(t.title ILIKE $${idx} OR t.description ILIKE $${idx})`);
    values.push(`%${params.search}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const offset = (params.page - 1) * params.limit;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM tasks t WHERE ${where}`,
    values
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const res = await query(
    `SELECT t.*, u.full_name AS assigned_to_name, cu.full_name AS created_by_name
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assigned_to
     LEFT JOIN users cu ON cu.id = t.created_by
     WHERE ${where}
     ORDER BY CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END, t.due_date ASC NULLS LAST, t.created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...values, params.limit, offset]
  );

  return {
    items: res.rows,
    pagination: buildPaginationMeta(params.page, params.limit, total),
  };
}

export async function createTask(
  organizationId: string,
  actorId: string,
  data: {
    title: string;
    description?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    assignedTo?: string | null;
    dueDate?: string | null;
    priority: string;
    status: string;
  }
) {
  const res = await query(
    `INSERT INTO tasks (
       organization_id, title, description, entity_type, entity_id, assigned_to,
       due_date, priority, status, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8, $9, $10)
     RETURNING *`,
    [
      organizationId,
      data.title,
      data.description ?? null,
      data.entityType ?? null,
      data.entityId ?? null,
      data.assignedTo ?? actorId,
      data.dueDate ?? null,
      data.priority,
      data.status,
      actorId,
    ]
  );
  return res.rows[0];
}

export async function updateTask(
  organizationId: string,
  id: string,
  data: Record<string, unknown>
) {
  const columnMap: Record<string, string> = {
    title: 'title',
    description: 'description',
    entityType: 'entity_type',
    entityId: 'entity_id',
    assignedTo: 'assigned_to',
    dueDate: 'due_date',
    priority: 'priority',
    status: 'status',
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
  if (data.status === 'completed') {
    updates.push('completed_at = NOW()');
  }

  if (updates.length === 0) {
    const existing = await query('SELECT * FROM tasks WHERE id = $1 AND organization_id = $2', [
      id,
      organizationId,
    ]);
    if (!existing.rows[0]) throw new NotFoundError('Task not found');
    return existing.rows[0];
  }

  updates.push('updated_at = NOW()');
  values.push(id, organizationId);

  const res = await query(
    `UPDATE tasks SET ${updates.join(', ')}
     WHERE id = $${idx++} AND organization_id = $${idx++}
     RETURNING *`,
    values
  );
  if (!res.rows[0]) throw new NotFoundError('Task not found');
  return res.rows[0];
}

export async function completeTask(organizationId: string, actorId: string, id: string) {
  return withTransaction(async (client) => {
    const taskRes = await client.query(
      `UPDATE tasks
       SET status = 'completed', completed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND organization_id = $2
       RETURNING *`,
      [id, organizationId]
    );
    const task = taskRes.rows[0];
    if (!task) throw new NotFoundError('Task not found');

    if (task.entity_type && task.entity_id) {
      await client.query(
        `INSERT INTO activities (
           organization_id, entity_type, entity_id, activity_type, subject, body, created_by
         )
         VALUES ($1, $2, $3, 'system', $4, $5, $6)`,
        [
          organizationId,
          task.entity_type,
          task.entity_id,
          `Task completed: ${task.title}`,
          task.description || 'Follow-up task marked as completed.',
          actorId,
        ]
      );
    }

    return task;
  });
}

export async function deleteTask(organizationId: string, id: string) {
  const res = await query(
    'DELETE FROM tasks WHERE id = $1 AND organization_id = $2 RETURNING id',
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Task not found');
}
