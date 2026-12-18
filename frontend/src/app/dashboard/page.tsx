'use client';

import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { Bot, Briefcase, GitBranch, ShieldCheck, UserCheck, Users } from 'lucide-react';

export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <AppShell
      title="CRM Command Center"
      subtitle={`Welcome back, ${user?.fullName ?? 'User'} — ${user?.organizationName ?? 'Tenant Workspace'}`}
    >
      <div className="grid grid-cols-1 md:grid-cols-4 gap-5 mb-8">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Tenant
            </span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-2 truncate">
            {user?.organizationName || 'Organization'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Isolated tenant boundary active</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Your RBAC Role
            </span>
            <Users className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-2 capitalize">
            {user?.role.replace('_', ' ')}
          </p>
          <p className="text-xs text-slate-500 mt-1">{user?.email}</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pipeline Workspace
            </span>
            <GitBranch className="h-4 w-4 text-amber-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-2">Sales &amp; Deals</p>
          <Link href="/pipeline" className="text-xs text-indigo-600 font-medium mt-1 inline-block">
            Open Kanban board →
          </Link>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              AI &amp; Agent Copilot
            </span>
            <Bot className="h-4 w-4 text-violet-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-2">RAG + LangGraph</p>
          <Link href="/ai" className="text-xs text-indigo-600 font-medium mt-1 inline-block">
            Launch AI Assistant →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link
          href="/leads"
          className="bg-white p-6 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-colors"
        >
          <UserCheck className="h-6 w-6 text-indigo-600 mb-3" />
          <h2 className="font-semibold text-slate-900">Leads &amp; Scoring</h2>
          <p className="text-sm text-slate-500 mt-1">
            Capture, score, qualify, and convert leads into contacts, companies, and deals.
          </p>
        </Link>
        <Link
          href="/opportunities"
          className="bg-white p-6 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-colors"
        >
          <Briefcase className="h-6 w-6 text-indigo-600 mb-3" />
          <h2 className="font-semibold text-slate-900">Opportunities &amp; Teams</h2>
          <p className="text-sm text-slate-500 mt-1">
            Track deal value, stage probability, close dates, and multi-rep selling teams.
          </p>
        </Link>
        <Link
          href="/analytics"
          className="bg-white p-6 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-colors"
        >
          <GitBranch className="h-6 w-6 text-indigo-600 mb-3" />
          <h2 className="font-semibold text-slate-900">Forecasts &amp; Analytics</h2>
          <p className="text-sm text-slate-500 mt-1">
            Analyze weighted revenue forecasts, funnel conversion rates, and team attainment.
          </p>
        </Link>
      </div>
    </AppShell>
  );
}
