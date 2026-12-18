import { query, withTransaction } from '../db/pool';
import { NotFoundError } from '../utils/errors';
import { deliverIntegrationEvent } from './integrations.service';

interface AutomationRuleRow {
  id: string;
  organization_id: string;
  name: string;
  trigger_event: string;
  condition_json: Record<string, unknown>;
  action_type: 'create_task' | 'log_activity' | 'adjust_score' | 'dispatch_webhook';
  action_config: Record<string, unknown>;
  is_active: boolean;
}

export async function listAutomationRules(organizationId: string) {
  const res = await query(
    `SELECT ar.*, u.full_name AS created_by_name
     FROM automation_rules ar
     LEFT JOIN users u ON u.id = ar.created_by
     WHERE ar.organization_id = $1
     ORDER BY ar.created_at DESC`,
    [organizationId]
  );
  return res.rows;
}

export async function createAutomationRule(
  organizationId: string,
  actorId: string,
  data: {
    name: string;
    description?: string | null;
    triggerEvent: string;
    conditionJson: Record<string, unknown>;
    actionType: string;
    actionConfig: Record<string, unknown>;
    isActive: boolean;
  }
) {
  const res = await query(
    `INSERT INTO automation_rules (
       organization_id, name, description, trigger_event, condition_json,
       action_type, action_config, is_active, created_by
     )
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9)
     RETURNING *`,
    [
      organizationId,
      data.name,
      data.description ?? null,
      data.triggerEvent,
      JSON.stringify(data.conditionJson || {}),
      data.actionType,
      JSON.stringify(data.actionConfig || {}),
      data.isActive,
      actorId,
    ]
  );
  return res.rows[0];
}

export async function toggleAutomationRule(organizationId: string, id: string) {
  const res = await query(
    `UPDATE automation_rules
     SET is_active = NOT is_active, updated_at = NOW()
     WHERE id = $1 AND organization_id = $2
     RETURNING *`,
    [id, organizationId]
  );
  if (!res.rows[0]) throw new NotFoundError('Automation rule not found');
  return res.rows[0];
}

export async function listAutomationRuns(organizationId: string, ruleId: string) {
  const res = await query(
    `SELECT * FROM automation_runs
     WHERE organization_id = $1 AND rule_id = $2
     ORDER BY executed_at DESC
     LIMIT 50`,
    [organizationId, ruleId]
  );
  return res.rows;
}

export async function executeAutomationRule(params: {
  organizationId: string;
  rule: AutomationRuleRow;
  payload: Record<string, unknown>;
  actorId?: string | null;
}) {
  const { organizationId, rule, payload } = params;
  let summary = '';

  await withTransaction(async (client) => {
    if (rule.action_type === 'create_task') {
      const title =
        (typeof rule.action_config.taskTitle === 'string' && rule.action_config.taskTitle) ||
        `Automated follow-up: ${rule.name}`;
      const priority =
        (typeof rule.action_config.priority === 'string' && rule.action_config.priority) ||
        'high';
      await client.query(
        `INSERT INTO tasks (organization_id, title, entity_type, entity_id, priority, status, created_by)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6)`,
        [
          organizationId,
          title,
          typeof payload.entityType === 'string' ? payload.entityType : null,
          typeof payload.entityId === 'string' ? payload.entityId : null,
          priority,
          params.actorId ?? null,
        ]
      );
      summary = `Created follow-up task: ${title}`;
    } else if (rule.action_type === 'log_activity') {
      const entityType =
        typeof payload.entityType === 'string' ? payload.entityType : 'lead';
      const entityId = typeof payload.entityId === 'string' ? payload.entityId : null;
      if (entityId) {
        await client.query(
          `INSERT INTO activities (organization_id, entity_type, entity_id, activity_type, subject, body, created_by)
           VALUES ($1, $2, $3, 'system', $4, $5, $6)`,
          [
            organizationId,
            entityType,
            entityId,
            `Automation: ${rule.name}`,
            `Triggered by ${rule.trigger_event}`,
            params.actorId ?? null,
          ]
        );
      }
      summary = `Logged automated activity for ${rule.trigger_event}`;
    } else if (rule.action_type === 'adjust_score') {
      const delta = Number(rule.action_config.points ?? 10);
      if (typeof payload.leadId === 'string') {
        await client.query(
          `UPDATE leads
           SET score = LEAST(100, GREATEST(0, score + $1)), updated_at = NOW()
           WHERE id = $2 AND organization_id = $3`,
          [delta, payload.leadId, organizationId]
        );
      }
      summary = `Adjusted lead score by ${delta >= 0 ? '+' : ''}${delta}`;
    } else if (rule.action_type === 'dispatch_webhook') {
      const integrationId =
        typeof rule.action_config.integrationId === 'string'
          ? rule.action_config.integrationId
          : null;
      if (integrationId) {
        await deliverIntegrationEvent({
          organizationId,
          integrationId,
          eventType: rule.trigger_event,
          payload,
          client,
        });
        summary = `Dispatched integration event to ${integrationId}`;
      } else {
        summary = 'No integrationId configured for dispatch_webhook';
      }
    }

    await client.query(
      `INSERT INTO automation_runs (organization_id, rule_id, trigger_event, payload, status, result_summary)
       VALUES ($1, $2, $3, $4::jsonb, 'completed', $5)`,
      [organizationId, rule.id, rule.trigger_event, JSON.stringify(payload), summary]
    );

    await client.query(
      `UPDATE automation_rules
       SET run_count = run_count + 1, last_run_at = NOW()
       WHERE id = $1 AND organization_id = $2`,
      [rule.id, organizationId]
    );
  });

  return { ruleId: rule.id, summary };
}

export async function triggerRuleById(params: {
  organizationId: string;
  ruleId: string;
  actorId: string;
  payload: Record<string, unknown>;
}) {
  const res = await query<AutomationRuleRow>(
    'SELECT * FROM automation_rules WHERE id = $1 AND organization_id = $2',
    [params.ruleId, params.organizationId]
  );
  const rule = res.rows[0];
  if (!rule) throw new NotFoundError('Automation rule not found');
  return executeAutomationRule({
    organizationId: params.organizationId,
    rule,
    payload: params.payload,
    actorId: params.actorId,
  });
}

export async function fireAutomationEvent(params: {
  organizationId: string;
  triggerEvent: string;
  payload: Record<string, unknown>;
  actorId?: string | null;
}) {
  const rulesRes = await query<AutomationRuleRow>(
    `SELECT * FROM automation_rules
     WHERE organization_id = $1 AND trigger_event = $2 AND is_active = TRUE`,
    [params.organizationId, params.triggerEvent]
  );

  const results = [];
  for (const rule of rulesRes.rows) {
    results.push(
      await executeAutomationRule({
        organizationId: params.organizationId,
        rule,
        payload: params.payload,
        actorId: params.actorId,
      })
    );
  }
  return results;
}
