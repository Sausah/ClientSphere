import { query } from '../db/pool';

export async function getForecastSummary(organizationId: string, periodLabel = '2026-Q4') {
  const aggRes = await query<{
    closed_won: string;
    commit_amount: string;
    best_case_amount: string;
    open_pipeline: string;
    weighted_forecast: string;
    open_deals_count: string;
    won_deals_count: string;
  }>(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'won' THEN amount ELSE 0 END), 0)::text AS closed_won,
       COALESCE(SUM(CASE WHEN status = 'open' AND probability >= 75 THEN amount ELSE 0 END), 0)::text AS commit_amount,
       COALESCE(SUM(CASE WHEN status = 'open' AND probability >= 40 THEN amount ELSE 0 END), 0)::text AS best_case_amount,
       COALESCE(SUM(CASE WHEN status = 'open' THEN amount ELSE 0 END), 0)::text AS open_pipeline,
       COALESCE(SUM(CASE WHEN status = 'open' THEN (amount * probability / 100.0) ELSE 0 END), 0)::text AS weighted_forecast,
       COUNT(*) FILTER (WHERE status = 'open')::text AS open_deals_count,
       COUNT(*) FILTER (WHERE status = 'won')::text AS won_deals_count
     FROM opportunities
     WHERE organization_id = $1`,
    [organizationId]
  );

  const byRepRes = await query(
    `SELECT u.id AS user_id, u.full_name, u.email,
            COALESCE(sf.quota_amount, 250000) AS quota_amount,
            COALESCE(SUM(CASE WHEN o.status = 'won' THEN o.amount ELSE 0 END), 0) AS closed_won,
            COALESCE(SUM(CASE WHEN o.status = 'open' THEN (o.amount * o.probability / 100.0) ELSE 0 END), 0) AS weighted_pipeline,
            COUNT(o.id) FILTER (WHERE o.status = 'open')::int AS open_deals
     FROM users u
     LEFT JOIN sales_forecasts sf
       ON sf.user_id = u.id AND sf.organization_id = u.organization_id AND sf.period_label = $2
     LEFT JOIN opportunities o
       ON o.owner_id = u.id AND o.organization_id = u.organization_id
     WHERE u.organization_id = $1 AND u.role IN ('admin', 'sales_manager', 'sales_rep')
     GROUP BY u.id, u.full_name, u.email, sf.quota_amount
     ORDER BY weighted_pipeline DESC`,
    [organizationId, periodLabel]
  );

  const byStageRes = await query(
    `SELECT ps.id AS stage_id, ps.name AS stage_name, ps.probability, ps.color,
            COUNT(o.id)::int AS deal_count,
            COALESCE(SUM(o.amount), 0) AS total_amount,
            COALESCE(SUM(o.amount * o.probability / 100.0), 0) AS weighted_amount
     FROM pipeline_stages ps
     LEFT JOIN opportunities o ON o.stage_id = ps.id AND o.organization_id = $1
     WHERE ps.organization_id = $1
     GROUP BY ps.id, ps.name, ps.probability, ps.color, ps.position
     ORDER BY ps.position ASC`,
    [organizationId]
  );

  const row = aggRes.rows[0];
  return {
    periodLabel,
    summary: {
      closedWon: Number(row?.closed_won ?? 0),
      commitAmount: Number(row?.commit_amount ?? 0),
      bestCaseAmount: Number(row?.best_case_amount ?? 0),
      openPipeline: Number(row?.open_pipeline ?? 0),
      weightedForecast: Math.round(Number(row?.weighted_forecast ?? 0)),
      openDealsCount: Number(row?.open_deals_count ?? 0),
      wonDealsCount: Number(row?.won_deals_count ?? 0),
    },
    repBreakdown: byRepRes.rows,
    stageBreakdown: byStageRes.rows,
  };
}

export async function upsertForecastQuota(
  organizationId: string,
  data: {
    periodLabel: string;
    userId?: string | null;
    quotaAmount: number;
    committedOverride?: number | null;
    notes?: string | null;
  }
) {
  const res = await query(
    `INSERT INTO sales_forecasts (organization_id, period_label, user_id, quota_amount, committed_override, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (organization_id, period_label, user_id) DO UPDATE
     SET quota_amount = EXCLUDED.quota_amount,
         committed_override = EXCLUDED.committed_override,
         notes = EXCLUDED.notes,
         updated_at = NOW()
     RETURNING *`,
    [
      organizationId,
      data.periodLabel,
      data.userId ?? null,
      data.quotaAmount,
      data.committedOverride ?? null,
      data.notes ?? null,
    ]
  );
  return res.rows[0];
}
