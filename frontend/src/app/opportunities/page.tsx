'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Users } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { OrganizationUser, PaginatedResponse } from '@/lib/types';

interface TeamMember {
  userId: string;
  fullName: string;
  teamRole: string;
  splitPercentage: number;
}

interface Opportunity {
  id: string;
  name: string;
  company_name: string | null;
  stage_name: string;
  stage_color: string;
  amount: string;
  probability: number;
  status: string;
  expected_close_date: string | null;
  owner_name: string | null;
  team: TeamMember[];
}

interface Company {
  id: string;
  name: string;
}

export default function OpportunitiesPage() {
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [teamTargetOpp, setTeamTargetOpp] = useState<Opportunity | null>(null);
  const [teamUserId, setTeamUserId] = useState('');
  const [teamRole, setTeamRole] = useState('solutions_engineer');
  const [splitPct, setSplitPct] = useState('25');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    companyId: '',
    amount: '50000',
    expectedCloseDate: '',
  });

  const canWrite = hasRole('admin', 'sales_manager', 'sales_rep');

  const oppsQuery = useQuery({
    queryKey: ['opportunities', search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      return apiFetch<PaginatedResponse<Opportunity>>(`/opportunities?${params.toString()}`);
    },
  });

  const companiesQuery = useQuery({
    queryKey: ['companies-lookup'],
    queryFn: () => apiFetch<PaginatedResponse<Company>>('/companies?limit=100'),
  });

  const usersQuery = useQuery({
    queryKey: ['users-lookup'],
    queryFn: () => apiFetch<PaginatedResponse<OrganizationUser>>('/users?limit=100'),
    enabled: hasRole('admin', 'sales_manager'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/opportunities', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          companyId: form.companyId || null,
          amount: Number(form.amount || 0),
          expectedCloseDate: form.expectedCloseDate || null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      queryClient.invalidateQueries({ queryKey: ['pipeline-board'] });
      setShowCreate(false);
      setForm({ name: '', companyId: '', amount: '50000', expectedCloseDate: '' });
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Failed to create deal'),
  });

  const addTeamMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/opportunities/${teamTargetOpp!.id}/team`, {
        method: 'POST',
        body: JSON.stringify({
          userId: teamUserId,
          teamRole,
          splitPercentage: Number(splitPct || 0),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      setTeamTargetOpp(null);
      setTeamUserId('');
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Failed to assign team'),
  });

  return (
    <AppShell
      title="Opportunities & Selling Teams"
      subtitle="Manage revenue deals, close dates, and multi-member opportunity teams"
      actions={
        canWrite ? (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Opportunity
          </button>
        ) : null
      }
    >
      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {errorMsg}
        </div>
      )}

      {showCreate && canWrite && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="bg-white p-6 rounded-2xl border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-5 gap-4"
        >
          <input
            required
            placeholder="Opportunity Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <select
            value={form.companyId}
            onChange={(e) => setForm({ ...form, companyId: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          >
            <option value="">Company (optional)</option>
            {companiesQuery.data?.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            placeholder="Amount ($)"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="date"
            value={form.expectedCloseDate}
            onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
          >
            Create Deal
          </button>
        </form>
      )}

      {teamTargetOpp && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addTeamMutation.mutate();
          }}
          className="mb-6 bg-indigo-50 border border-indigo-200 rounded-2xl p-5 flex flex-wrap items-center gap-3"
        >
          <span className="text-sm font-semibold text-indigo-950">
            Assign Team Member to {teamTargetOpp.name}:
          </span>
          <select
            required
            value={teamUserId}
            onChange={(e) => setTeamUserId(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-sm"
          >
            <option value="">Select user...</option>
            {usersQuery.data?.items.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} ({u.role})
              </option>
            ))}
          </select>
          <select
            value={teamRole}
            onChange={(e) => setTeamRole(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-sm"
          >
            <option value="solutions_engineer">Solutions Engineer</option>
            <option value="executive_sponsor">Executive Sponsor</option>
            <option value="account_executive">Account Executive</option>
            <option value="support_lead">Support Lead</option>
          </select>
          <input
            type="number"
            min="0"
            max="100"
            value={splitPct}
            onChange={(e) => setSplitPct(e.target.value)}
            className="w-20 px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-sm"
            placeholder="Split %"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            Save Member
          </button>
          <button
            type="button"
            onClick={() => setTeamTargetOpp(null)}
            className="px-3 py-1.5 rounded-lg text-xs text-indigo-800 cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search opportunities..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm w-full"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="won">Won</option>
            <option value="lost">Lost</option>
          </select>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-semibold">Opportunity</th>
              <th className="px-5 py-3 font-semibold">Stage</th>
              <th className="px-5 py-3 font-semibold">Amount</th>
              <th className="px-5 py-3 font-semibold">Selling Team</th>
              <th className="px-5 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {oppsQuery.data?.items.map((opp) => (
              <tr key={opp.id} className="hover:bg-slate-50">
                <td className="px-5 py-3.5">
                  <p className="font-medium text-slate-900">{opp.name}</p>
                  <p className="text-xs text-slate-500">
                    {opp.company_name || 'Direct'} • {opp.probability}% prob
                  </p>
                </td>
                <td className="px-5 py-3.5">
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                    {opp.stage_name}
                  </span>
                </td>
                <td className="px-5 py-3.5 font-semibold text-slate-900">
                  ${Number(opp.amount).toLocaleString()}
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex flex-wrap gap-1">
                    {opp.team?.map((m) => (
                      <span
                        key={m.userId}
                        className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-medium"
                      >
                        {m.fullName} ({m.teamRole.replace('_', ' ')})
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3.5">
                  {hasRole('admin', 'sales_manager') && (
                    <button
                      onClick={() => setTeamTargetOpp(opp)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Assign Team
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
