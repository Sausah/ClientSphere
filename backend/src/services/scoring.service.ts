import { query } from '../db/pool';
import { NotFoundError } from '../utils/errors';
import { computeBaseLeadScore } from './leads.service';

interface ScoringRuleRow {
  id: string;
  name: string;
  field_name: string;
  operator: 'exists' | 'contains' | 'equals' | 'gte';
  match_value: string | null;
  points: number;
  is_active: boolean;
}

export async function listScoringRules(organizationId: string) {
  const res = await query(
    `SELECT * FROM lead_scoring_rules WHERE organization_id = $1 ORDER BY created_at DESC`,
    [organizationId]
  );
  return res.rows;
}

export async function createScoringRule(
  organizationId: string,
  data: {
    name: string;
    fieldName: string;
    operator: string;
    matchValue?: string | null;
    points: number;
    isActive: boolean;
  }
) {
  const res = await query(
    `INSERT INTO lead_scoring_rules (organization_id, name, field_name, operator, match_value, points, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      organizationId,
      data.name,
      data.fieldName,
      data.operator,
      data.matchValue ?? null,
      data.points,
      data.isActive,
    ]
  );
  return res.rows[0];
}

export async function recalculateLeadScore(organizationId: string, leadId: string) {
  const leadRes = await query(
    'SELECT * FROM leads WHERE id = $1 AND organization_id = $2',
    [leadId, organizationId]
  );
  const lead = leadRes.rows[0];
  if (!lead) throw new NotFoundError('Lead not found');

  let score = computeBaseLeadScore({
    email: lead.email,
    phone: lead.phone,
    companyName: lead.company_name,
    jobTitle: lead.job_title,
    source: lead.source,
    estimatedValue: Number(lead.estimated_value || 0),
  });

  const rulesRes = await query<ScoringRuleRow>(
    `SELECT * FROM lead_scoring_rules WHERE organization_id = $1 AND is_active = TRUE`,
    [organizationId]
  );

  for (const rule of rulesRes.rows) {
    const rawVal = lead[rule.field_name];
    const strVal = rawVal !== null && rawVal !== undefined ? String(rawVal).toLowerCase() : '';
    const matchVal = (rule.match_value || '').toLowerCase();

    let matched = false;
    if (rule.operator === 'exists') {
      matched = strVal.length > 0;
    } else if (rule.operator === 'contains') {
      matched = matchVal.length > 0 && strVal.includes(matchVal);
    } else if (rule.operator === 'equals') {
      matched = strVal === matchVal;
    } else if (rule.operator === 'gte') {
      matched = Number(rawVal || 0) >= Number(rule.match_value || 0);
    }

    if (matched) score += rule.points;
  }

  // Engagement bonus from logged activities
  const actRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM activities
     WHERE organization_id = $1 AND entity_type = 'lead' AND entity_id = $2`,
    [organizationId, leadId]
  );
  const activityBonus = Math.min(15, Number(actRes.rows[0]?.count ?? 0) * 5);
  score = Math.min(100, Math.max(0, score + activityBonus));

  const updated = await query(
    `UPDATE leads SET score = $1, updated_at = NOW()
     WHERE id = $2 AND organization_id = $3
     RETURNING *`,
    [score, leadId, organizationId]
  );
  return updated.rows[0];
}
