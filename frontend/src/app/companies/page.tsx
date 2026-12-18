'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { PaginatedResponse } from '@/lib/types';

interface Company {
  id: string;
  name: string;
  domain: string | null;
  industry: string | null;
  employee_count: number | null;
  annual_revenue: string | null;
  contact_count: number;
  opportunity_count: number;
}

export default function CompaniesPage() {
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    domain: '',
    industry: '',
    employeeCount: '',
  });

  const canWrite = hasRole('admin', 'sales_manager', 'sales_rep', 'marketing');

  const companiesQuery = useQuery({
    queryKey: ['companies', search],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search) params.set('search', search);
      return apiFetch<PaginatedResponse<Company>>(`/companies?${params.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/companies', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          domain: form.domain || null,
          industry: form.industry || null,
          employeeCount: form.employeeCount ? Number(form.employeeCount) : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['companies'] });
      setShowCreate(false);
      setForm({ name: '', domain: '', industry: '', employeeCount: '' });
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Failed to create company'),
  });

  return (
    <AppShell
      title="Companies & Accounts"
      subtitle="Enterprise accounts with contact hierarchies and open pipeline"
      actions={
        canWrite ? (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Company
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
          className="bg-white p-6 rounded-2xl border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4"
        >
          <input
            required
            placeholder="Company Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            placeholder="Domain (e.g. acme.com)"
            value={form.domain}
            onChange={(e) => setForm({ ...form, domain: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            placeholder="Industry"
            value={form.industry}
            onChange={(e) => setForm({ ...form, industry: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
          >
            Create Company
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <div className="relative w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search companies..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm w-full"
            />
          </div>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-semibold">Company</th>
              <th className="px-5 py-3 font-semibold">Industry</th>
              <th className="px-5 py-3 font-semibold">Contacts</th>
              <th className="px-5 py-3 font-semibold">Opportunities</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {companiesQuery.data?.items.map((comp) => (
              <tr key={comp.id} className="hover:bg-slate-50">
                <td className="px-5 py-3.5">
                  <p className="font-medium text-slate-900">{comp.name}</p>
                  <p className="text-xs text-slate-500">{comp.domain || 'No domain'}</p>
                </td>
                <td className="px-5 py-3.5 text-slate-700">{comp.industry || '—'}</td>
                <td className="px-5 py-3.5 text-slate-700">{comp.contact_count}</td>
                <td className="px-5 py-3.5 text-slate-700">{comp.opportunity_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
