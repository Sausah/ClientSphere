'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightCircle, Plus, Search, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { PaginatedResponse } from '@/lib/types';

interface Lead {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  company_name: string | null;
  job_title: string | null;
  source: string;
  status: string;
  score: number;
  estimated_value: string;
  owner_name: string | null;
  created_at: string;
}

export default function LeadsPage() {
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    companyName: '',
    jobTitle: '',
    source: 'website',
    estimatedValue: '25000',
  });

  const canWrite = hasRole('admin', 'sales_manager', 'sales_rep', 'marketing');
  const canConvert = hasRole('admin', 'sales_manager', 'sales_rep');

  const leadsQuery = useQuery({
    queryKey: ['leads', search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      return apiFetch<PaginatedResponse<Lead>>(`/leads?${params.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/leads', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || null,
          phone: form.phone || null,
          companyName: form.companyName || null,
          jobTitle: form.jobTitle || null,
          estimatedValue: Number(form.estimatedValue || 0),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      setShowCreate(false);
      setForm({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        companyName: '',
        jobTitle: '',
        source: 'website',
        estimatedValue: '25000',
      });
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Failed to create lead'),
  });

  const convertMutation = useMutation({
    mutationFn: (lead: Lead) =>
      apiFetch(`/leads/${lead.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          createOpportunity: true,
          opportunityAmount: Number(lead.estimated_value || 0),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['companies'] });
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
      setConvertingLead(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Conversion failed'),
  });

  return (
    <AppShell
      title="Leads & Qualification"
      subtitle="Score, qualify, and convert inbound and outbound prospects"
      actions={
        canWrite ? (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Lead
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
            placeholder="First Name"
            value={form.firstName}
            onChange={(e) => setForm({ ...form, firstName: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            required
            placeholder="Last Name"
            value={form.lastName}
            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            placeholder="Company Name"
            value={form.companyName}
            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            placeholder="Job Title"
            value={form.jobTitle}
            onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <select
            value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          >
            <option value="website">Website</option>
            <option value="referral">Referral</option>
            <option value="outbound">Outbound</option>
            <option value="event">Event</option>
            <option value="partner">Partner</option>
          </select>
          <input
            type="number"
            min="0"
            placeholder="Est. Value ($)"
            value={form.estimatedValue}
            onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
          >
            {createMutation.isPending ? 'Saving...' : 'Create Lead'}
          </button>
        </form>
      )}

      {convertingLead && (
        <div className="mb-6 bg-indigo-50 border border-indigo-200 rounded-2xl p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-indigo-950">
              Convert {convertingLead.first_name} {convertingLead.last_name}?
            </p>
            <p className="text-xs text-indigo-700 mt-1">
              This atomically creates a Contact, links/creates{' '}
              {convertingLead.company_name || 'Company'}, and opens an Opportunity worth $
              {Number(convertingLead.estimated_value).toLocaleString()}.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setConvertingLead(null)}
              className="px-3 py-1.5 rounded-lg border border-indigo-300 text-xs font-medium text-indigo-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => convertMutation.mutate(convertingLead)}
              disabled={convertMutation.isPending}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              {convertMutation.isPending ? 'Converting...' : 'Confirm Convert'}
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search leads..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm w-64"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="new">New</option>
            <option value="contacted">Contacted</option>
            <option value="qualified">Qualified</option>
            <option value="unqualified">Unqualified</option>
            <option value="converted">Converted</option>
          </select>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-semibold">Lead</th>
              <th className="px-5 py-3 font-semibold">Company</th>
              <th className="px-5 py-3 font-semibold">Score</th>
              <th className="px-5 py-3 font-semibold">Est. Value</th>
              <th className="px-5 py-3 font-semibold">Status</th>
              <th className="px-5 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leadsQuery.data?.items.map((lead) => (
              <tr key={lead.id} className="hover:bg-slate-50">
                <td className="px-5 py-3.5">
                  <p className="font-medium text-slate-900">
                    {lead.first_name} {lead.last_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {lead.job_title || 'Prospect'} • {lead.email || 'No email'}
                  </p>
                </td>
                <td className="px-5 py-3.5 text-slate-700">{lead.company_name || '—'}</td>
                <td className="px-5 py-3.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      lead.score >= 75
                        ? 'bg-emerald-50 text-emerald-700'
                        : lead.score >= 50
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    {lead.score}
                  </span>
                </td>
                <td className="px-5 py-3.5 font-medium text-slate-800">
                  ${Number(lead.estimated_value).toLocaleString()}
                </td>
                <td className="px-5 py-3.5">
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium capitalize">
                    {lead.status}
                  </span>
                </td>
                <td className="px-5 py-3.5">
                  {canConvert && lead.status !== 'converted' ? (
                    <button
                      onClick={() => setConvertingLead(lead)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 cursor-pointer"
                    >
                      <ArrowRightCircle className="h-3.5 w-3.5" />
                      Convert
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">
                      {lead.status === 'converted' ? 'Converted' : 'Read-only'}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {leadsQuery.data?.items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                  No leads found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
