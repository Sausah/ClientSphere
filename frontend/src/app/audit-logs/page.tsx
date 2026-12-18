'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';
import { PaginatedResponse } from '@/lib/types';

interface AuditLog {
  id: string;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  ip_address: string | null;
  created_at: string;
}

export default function AuditLogsPage() {
  const [search, setSearch] = useState('');

  const logsQuery = useQuery({
    queryKey: ['audit-logs', search],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search) params.set('search', search);
      return apiFetch<PaginatedResponse<AuditLog>>(`/audit-logs?${params.toString()}`);
    },
  });

  return (
    <AppShell
      title="Immutable Audit Logs"
      subtitle="Compliance trail of security, RBAC, pipeline, and AI approval actions"
    >
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <input
            type="text"
            placeholder="Filter by actor, action, or entity..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm w-72"
          />
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-semibold">Timestamp</th>
              <th className="px-5 py-3 font-semibold">Actor</th>
              <th className="px-5 py-3 font-semibold">Action</th>
              <th className="px-5 py-3 font-semibold">Entity</th>
              <th className="px-5 py-3 font-semibold">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logsQuery.data?.items.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50">
                <td className="px-5 py-3 text-xs text-slate-500">
                  {new Date(log.created_at).toLocaleString()}
                </td>
                <td className="px-5 py-3 text-slate-800">{log.actor_email || 'System'}</td>
                <td className="px-5 py-3">
                  <code className="px-2 py-0.5 rounded bg-slate-100 text-xs">{log.action}</code>
                </td>
                <td className="px-5 py-3 text-xs text-slate-600">{log.entity_type}</td>
                <td className="px-5 py-3 text-xs text-slate-400">{log.ip_address || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
