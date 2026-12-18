import { query } from '../db/pool';

export async function getAnalyticsOverview(organizationId: string) {
  const countsRes = await query<{
    total_leads: string;
    converted_leads: string;
    total_contacts: string;
    total_companies: string;
    open_opportunities: string;
    won_opportunities: string;
    lost_opportunities: string;
    won_revenue: string;
    pipeline_value: string;
    avg_lead_score: string;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM leads WHERE organization_id = $1)::text AS total_leads,
       (SELECT COUNT(*) FROM leads WHERE organization_id = $1 AND status = 'converted')::text AS converted_leads,
       (SELECT COUNT(*) FROM contacts WHERE organization_id = $1)::text AS total_contacts,
       (SELECT COUNT(*) FROM companies WHERE organization_id = $1)::text AS total_companies,
       (SELECT COUNT(*) FROM opportunities WHERE organization_id = $1 AND status = 'open')::text AS open_opportunities,
       (SELECT COUNT(*) FROM opportunities WHERE organization_id = $1 AND status = 'won')::text AS won_opportunities,
       (SELECT COUNT(*) FROM opportunities WHERE organization_id = $1 AND status = 'lost')::text AS lost_opportunities,
       (SELECT COALESCE(SUM(amount), 0) FROM opportunities WHERE organization_id = $1 AND status = 'won')::text AS won_revenue,
       (SELECT COALESCE(SUM(amount), 0) FROM opportunities WHERE organization_id = $1 AND status = 'open')::text AS pipeline_value,
       (SELECT COALESCE(ROUND(AVG(score)), 0) FROM leads WHERE organization_id = $1)::text AS avg_lead_score`,
    [organizationId]
  );

  const leadSourcesRes = await query(
    `SELECT source, COUNT(*)::int AS count, COALESCE(ROUND(AVG(score)), 0)::int AS avg_score
     FROM leads
     WHERE organization_id = $1
     GROUP BY source
     ORDER BY count DESC`,
    [organizationId]
  );

  const activitiesRes = await query(
    `SELECT activity_type, COUNT(*)::int AS count
     FROM activities
     WHERE organization_id = $1
     GROUP BY activity_type
     ORDER BY count DESC`,
    [organizationId]
  );

  const row = countsRes.rows[0];
  const totalLeads = Number(row?.total_leads ?? 0);
  const convertedLeads = Number(row?.converted_leads ?? 0);
  const wonCount = Number(row?.won_opportunities ?? 0);
  const lostCount = Number(row?.lost_opportunities ?? 0);

  return {
    kpis: {
      totalLeads,
      convertedLeads,
      leadConversionRate: totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0,
      totalContacts: Number(row?.total_contacts ?? 0),
      totalCompanies: Number(row?.total_companies ?? 0),
      openOpportunities: Number(row?.open_opportunities ?? 0),
      wonOpportunities: wonCount,
      winRate:
        wonCount + lostCount > 0 ? Math.round((wonCount / (wonCount + lostCount)) * 100) : 0,
      wonRevenue: Number(row?.won_revenue ?? 0),
      pipelineValue: Number(row?.pipeline_value ?? 0),
      avgLeadScore: Number(row?.avg_lead_score ?? 0),
    },
    leadSources: leadSourcesRes.rows,
    activityBreakdown: activitiesRes.rows,
  };
}

export async function getAnalyticsFunnel(organizationId: string) {
  const res = await query(
    `SELECT ps.id, ps.name, ps.position, ps.probability, ps.color,
            COUNT(o.id)::int AS deal_count,
            COALESCE(SUM(o.amount), 0) AS total_amount
     FROM pipeline_stages ps
     LEFT JOIN opportunities o ON o.stage_id = ps.id AND o.organization_id = $1
     WHERE ps.organization_id = $1
     GROUP BY ps.id, ps.name, ps.position, ps.probability, ps.color
     ORDER BY ps.position ASC`,
    [organizationId]
  );
  return { stages: res.rows };
}
