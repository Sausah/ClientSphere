'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Link2, Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { PaginatedResponse } from '@/lib/types';

interface ContactCompany {
  companyId: string;
  companyName: string;
  roleTitle: string;
  isPrimary: boolean;
}

interface Contact {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  status: string;
  companies: ContactCompany[];
}

interface Company {
  id: string;
  name: string;
}

export default function ContactsPage() {
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [linkingContact, setLinkingContact] = useState<Contact | null>(null);
  const [linkCompanyId, setLinkCompanyId] = useState('');
  const [linkRoleTitle, setLinkRoleTitle] = useState('Executive Advisor');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    jobTitle: '',
  });

  const canWrite = hasRole('admin', 'sales_manager', 'sales_rep', 'marketing');

  const contactsQuery = useQuery({
    queryKey: ['contacts', search],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search) params.set('search', search);
      return apiFetch<PaginatedResponse<Contact>>(`/contacts?${params.toString()}`);
    },
  });

  const companiesQuery = useQuery({
    queryKey: ['companies-lookup'],
    queryFn: () => apiFetch<PaginatedResponse<Company>>('/companies?limit=100'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/contacts', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || null,
          phone: form.phone || null,
          jobTitle: form.jobTitle || null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      setShowCreate(false);
      setForm({ firstName: '', lastName: '', email: '', phone: '', jobTitle: '' });
      setErrorMsg(null);
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Failed to create contact'),
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/contacts/${linkingContact!.id}/companies`, {
        method: 'POST',
        body: JSON.stringify({
          companyId: linkCompanyId,
          roleTitle: linkRoleTitle,
          isPrimary: false,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      setLinkingContact(null);
      setLinkCompanyId('');
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Failed to link company'),
  });

  return (
    <AppShell
      title="Contacts & Affiliations"
      subtitle="Manage decision-makers and many-to-many company relationships"
      actions={
        canWrite ? (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Contact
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
            placeholder="Job Title"
            value={form.jobTitle}
            onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
          >
            Save Contact
          </button>
        </form>
      )}

      {linkingContact && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            linkMutation.mutate();
          }}
          className="mb-6 bg-indigo-50 border border-indigo-200 rounded-2xl p-5 flex flex-wrap items-center gap-3"
        >
          <span className="text-sm font-semibold text-indigo-950">
            Link {linkingContact.first_name} {linkingContact.last_name} to company:
          </span>
          <select
            required
            value={linkCompanyId}
            onChange={(e) => setLinkCompanyId(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-sm"
          >
            <option value="">Select company...</option>
            {companiesQuery.data?.items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            required
            value={linkRoleTitle}
            onChange={(e) => setLinkRoleTitle(e.target.value)}
            placeholder="Role at company"
            className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-white text-sm"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            Add Affiliation
          </button>
          <button
            type="button"
            onClick={() => setLinkingContact(null)}
            className="px-3 py-1.5 rounded-lg text-xs text-indigo-800 cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <div className="relative w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search contacts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm w-full"
            />
          </div>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-semibold">Contact</th>
              <th className="px-5 py-3 font-semibold">Email / Phone</th>
              <th className="px-5 py-3 font-semibold">Company Affiliations (M:N)</th>
              <th className="px-5 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {contactsQuery.data?.items.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-5 py-3.5">
                  <p className="font-medium text-slate-900">
                    {c.first_name} {c.last_name}
                  </p>
                  <p className="text-xs text-slate-500">{c.job_title || 'Contact'}</p>
                </td>
                <td className="px-5 py-3.5 text-slate-600">
                  <p>{c.email || '—'}</p>
                  <p className="text-xs text-slate-400">{c.phone || ''}</p>
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex flex-wrap gap-1.5">
                    {c.companies?.map((comp) => (
                      <span
                        key={comp.companyId}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-700"
                      >
                        <Building2 className="h-3 w-3 text-slate-500" />
                        {comp.companyName} ({comp.roleTitle})
                      </span>
                    ))}
                    {(!c.companies || c.companies.length === 0) && (
                      <span className="text-xs text-slate-400">No linked company</span>
                    )}
                  </div>
                </td>
                <td className="px-5 py-3.5">
                  {canWrite && (
                    <button
                      onClick={() => setLinkingContact(c)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Link Company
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
