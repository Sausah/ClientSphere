'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';

interface OverviewResponse {
  kpis: {
    totalLeads: number;
    convertedLeads: number;
    leadConversionRate: number;
    totalContacts: number;
    totalCompanies: number;
    openOpportunities: number;
    wonOpportunities: number;
    winRate: number;
    wonRevenue: number;
    pipelineValue: number;
    avgLeadScore: number;
  };
  leadSources: Array<{ source: string; count: number; avg_score: number }>;
  activityBreakdown: Array<{ activity_type: string; count: number }>;
}

interface FunnelResponse {
  stages: Array<{
    id: string;
    name: string;
    color: string;
    deal_count: number;
    total_amount: string;
  }>;
}

export default function AnalyticsPage() {
  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => apiFetch<OverviewResponse>('/analytics/overview'),
  });

  const funnelQuery = useQuery({
    queryKey: ['analytics-funnel'],
    queryFn: () => apiFetch<FunnelResponse>('/analytics/funnel'),
  });

  const kpis = overviewQuery.data?.kpis;

  return (
    <AppShell
      title="CRM Analytics & Revenue Intelligence"
      subtitle="Conversion metrics, lead source ROI, and pipeline velocity"
    >
      {kpis && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-5 mb-8">
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs font-semibold uppercase text-slate-500">Won Revenue</p>
            <p className="text-2xl font-bold text-emerald-600 mt-2">
              ${kpis.wonRevenue.toLocaleString()}
            </p>
            <p className="text-xs text-slate-400 mt-1">Win Rate: {kpis.winRate}%</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs font-semibold uppercase text-slate-500">Open Pipeline</p>
            <p className="text-2xl font-bold text-indigo-600 mt-2">
              ${kpis.pipelineValue.toLocaleString()}
            </p>
            <p className="text-xs text-slate-400 mt-1">{kpis.openOpportunities} active deals</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs font-semibold uppercase text-slate-500">Lead Conversion</p>
            <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.leadConversionRate}%</p>
            <p className="text-xs text-slate-400 mt-1">
              {kpis.convertedLeads} / {kpis.totalLeads} leads
            </p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs font-semibold uppercase text-slate-500">Avg Lead Score</p>
            <p className="text-2xl font-bold text-slate-900 mt-2">{kpis.avgLeadScore} / 100</p>
            <p className="text-xs text-slate-400 mt-1">
              {kpis.totalCompanies} companies • {kpis.totalContacts} contacts
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Pipeline Funnel</h2>
          <div className="space-y-3">
            {funnelQuery.data?.stages.map((st) => (
              <div key={st.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold text-slate-800">{st.name}</span>
                  <span className="text-slate-600">
                    {st.deal_count} deals • ${Number(st.total_amount).toLocaleString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Lead Sources &amp; Quality</h2>
          <div className="space-y-3">
            {overviewQuery.data?.leadSources.map((src) => (
              <div
                key={src.source}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-sm"
              >
                <span className="font-medium capitalize text-slate-800">{src.source}</span>
                <span className="text-slate-600">
                  {src.count} leads • Avg Score: <strong>{src.avg_score}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
