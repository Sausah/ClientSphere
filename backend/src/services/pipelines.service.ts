import { PoolClient } from 'pg';
import { pool, query, withTransaction } from '../db/pool';
import { NotFoundError } from '../utils/errors';

const DEFAULT_STAGES = [
  { name: 'Qualification', position: 1, probability: 20, isClosedWon: false, isClosedLost: false, color: '#6366f1' },
  { name: 'Discovery', position: 2, probability: 40, isClosedWon: false, isClosedLost: false, color: '#3b82f6' },
  { name: 'Proposal', position: 3, probability: 60, isClosedWon: false, isClosedLost: false, color: '#f59e0b' },
  { name: 'Negotiation', position: 4, probability: 80, isClosedWon: false, isClosedLost: false, color: '#ec4899' },
  { name: 'Closed Won', position: 5, probability: 100, isClosedWon: true, isClosedLost: false, color: '#10b981' },
  { name: 'Closed Lost', position: 6, probability: 0, isClosedWon: false, isClosedLost: true, color: '#ef4444' },
];

export async function ensureDefaultPipeline(organizationId: string, externalClient?: PoolClient) {
  const runner = externalClient ?? pool;
  const existing = await runner.query<{ id: string }>(
    `SELECT id FROM pipelines WHERE organization_id = $1 ORDER BY is_default DESC, created_at ASC LIMIT 1`,
    [organizationId]
  );

  if (existing.rows[0]) {
    const stagesRes = await runner.query(
      `SELECT * FROM pipeline_stages WHERE pipeline_id = $1 ORDER BY position ASC`,
      [existing.rows[0].id]
    );
    return { pipelineId: existing.rows[0].id, stages: stagesRes.rows };
  }

  const createInClient = async (client: PoolClient) => {
    const pipeRes = await client.query<{ id: string }>(
      `INSERT INTO pipelines (organization_id, name, description, is_default)
       VALUES ($1, 'Enterprise Sales Pipeline', 'Default B2B revenue pipeline', TRUE)
       RETURNING id`,
      [organizationId]
    );
    const pipelineId = pipeRes.rows[0].id;

    const stages = [];
    for (const s of DEFAULT_STAGES) {
      const stRes = await client.query(
        `INSERT INTO pipeline_stages (
           organization_id, pipeline_id, name, position, probability, is_closed_won, is_closed_lost, color
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          organizationId,
          pipelineId,
          s.name,
          s.position,
          s.probability,
          s.isClosedWon,
          s.isClosedLost,
          s.color,
        ]
      );
      stages.push(stRes.rows[0]);
    }
    return { pipelineId, stages };
  };

  if (externalClient) {
    return createInClient(externalClient);
  }
  return withTransaction(createInClient);
}

export async function listPipelines(organizationId: string) {
  await ensureDefaultPipeline(organizationId);
  const res = await query(
    `SELECT p.*,
            COALESCE(
              (SELECT json_agg(ps.* ORDER BY ps.position ASC)
               FROM pipeline_stages ps
               WHERE ps.pipeline_id = p.id),
              '[]'::json
            ) AS stages
     FROM pipelines p
     WHERE p.organization_id = $1
     ORDER BY p.is_default DESC, p.created_at ASC`,
    [organizationId]
  );
  return res.rows;
}

export async function getPipelineBoard(organizationId: string, pipelineId?: string) {
  const defaultPipe = await ensureDefaultPipeline(organizationId);
  const targetPipelineId = pipelineId || defaultPipe.pipelineId;

  const pipeRes = await query(
    'SELECT * FROM pipelines WHERE id = $1 AND organization_id = $2',
    [targetPipelineId, organizationId]
  );
  if (!pipeRes.rows[0]) throw new NotFoundError('Pipeline not found');

  const stagesRes = await query(
    `SELECT * FROM pipeline_stages
     WHERE pipeline_id = $1 AND organization_id = $2
     ORDER BY position ASC`,
    [targetPipelineId, organizationId]
  );

  const oppsRes = await query(
    `SELECT o.*, c.name AS company_name,
            ct.first_name || ' ' || ct.last_name AS primary_contact_name,
            u.full_name AS owner_name
     FROM opportunities o
     LEFT JOIN companies c ON c.id = o.company_id
     LEFT JOIN contacts ct ON ct.id = o.primary_contact_id
     LEFT JOIN users u ON u.id = o.owner_id
     WHERE o.pipeline_id = $1 AND o.organization_id = $2
     ORDER BY o.updated_at DESC`,
    [targetPipelineId, organizationId]
  );

  return {
    pipeline: pipeRes.rows[0],
    stages: stagesRes.rows,
    opportunities: oppsRes.rows,
  };
}

export async function createPipeline(
  organizationId: string,
  data: {
    name: string;
    description?: string | null;
    isDefault: boolean;
    stages: Array<{
      name: string;
      position: number;
      probability: number;
      isClosedWon: boolean;
      isClosedLost: boolean;
      color: string;
    }>;
  }
) {
  return withTransaction(async (client) => {
    if (data.isDefault) {
      await client.query(
        'UPDATE pipelines SET is_default = FALSE WHERE organization_id = $1',
        [organizationId]
      );
    }

    const pipeRes = await client.query(
      `INSERT INTO pipelines (organization_id, name, description, is_default)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [organizationId, data.name, data.description ?? null, data.isDefault]
    );
    const pipeline = pipeRes.rows[0];

    const stages = [];
    for (const s of data.stages) {
      const stRes = await client.query(
        `INSERT INTO pipeline_stages (
           organization_id, pipeline_id, name, position, probability, is_closed_won, is_closed_lost, color
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          organizationId,
          pipeline.id,
          s.name,
          s.position,
          s.probability,
          s.isClosedWon,
          s.isClosedLost,
          s.color,
        ]
      );
      stages.push(stRes.rows[0]);
    }

    return { ...pipeline, stages };
  });
}
