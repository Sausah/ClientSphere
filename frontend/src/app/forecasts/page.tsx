'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';

interface ForecastResponse {
  periodLabel: string;
  summary: {
    closedWon: number;
    commitAmount: number;
    bestCaseAmount: number;
    openPipeline: number;
    weightedForecast: number;
    openDealsCount: number;
    wonDealsCount: number;
  };
  repBreakdown: Array<{
    user_id: string;
    full_name: string;
    quota_amount: string;
    closed_won: string;
    weighted_pipeline: string;
    open_deals: number;
  }>;
  stageBreakdown: Array<{
    stage_id: string;
    stage_name: string;
    probability: number;
    color: string;
    deal_count: number;
    total_amount: string;
    weighted_amount: string;
  }>;
}

export default function ForecastsPage() {
  const forecastQuery = useQuery({
    queryKey: ['forecasts', '2026-Q4'],
    queryFn: () => apiFetch<ForecastResponse>('/forecasts?period=2026-Q4'),
  });

  const data = forecastQuery.data;

  return (
    <AppShell
      title="Sales Forecasting"
      subtitle="Weighted revenue projections, commit vs best-case tiers, and quota attainment"
    >
      {data && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-5 mb-8">
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <p className="text-xs font-semibold uppercase text-slate-500">Closed Won</p>
              <p className="text-2xl font-bold text-emerald-600 mt-2">
                ${data.summary.closedWon.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400 mt-1">{data.summary.wonDealsCount} won deals</p>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <p className="text-xs font-semibold uppercase text-slate-500">Weighted Forecast</p>
              <p className="text-2xl font-bold text-indigo-600 mt-2">
                ${data.summary.weightedForecast.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400 mt-1">Probability-adjusted open pipeline</p>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <p className="text-xs font-semibold uppercase text-slate-500">Commit (≥75%)</p>
              <p className="text-2xl font-bold text-slate-900 mt-2">
                ${data.summary.commitAmount.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400 mt-1">High-confidence deals</p>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <p className="text-xs font-semibold uppercase text-slate-500">Open Pipeline</p>
              <p className="text-2xl font-bold text-slate-900 mt-2">
                ${data.summary.openPipeline.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400 mt-1">{data.summary.openDealsCount} open deals</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Pipeline by Stage</h2>
              <div className="space-y-3">
                {data.stageBreakdown.map((st) => (
                  <div key={st.stage_id} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: st.color }}
                      />
                      <span className="font-medium text-slate-800">{st.stage_name}</span>
                      <span className="text-xs text-slate-400">({st.deal_count} deals)</span>
                    </div>
                    <div className="text-right">
                      <span className="font-semibold text-slate-900">
                        ${Math.round(Number(st.weighted_amount)).toLocaleString()}
                      </span>
                      <span className="text-xs text-slate-400 ml-1">
                        / ${Number(st.total_amount).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Rep Quota Attainment</h2>
              <div className="space-y-4">
                {data.repBreakdown.map((rep) => {
                  const quota = Number(rep.quota_amount || 250000);
                  const attained = Number(rep.closed_won) + Number(rep.weighted_pipeline);
                  const pct = Math.min(100, Math.round((attained / Math.max(1, quota)) * 100));
                  return (
                    <div key={rep.user_id}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-800">{rep.full_name}</span>
                        <span className="text-xs text-slate-600">
                          ${Math.round(attained).toLocaleString()} / ${quota.toLocaleString()} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}
