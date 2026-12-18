'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitMerge } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';

interface DuplicatePair {
  primary_id: string;
  duplicate_id: string;
  primary_name: string;
  primary_email: string | null;
  duplicate_name: string;
  duplicate_email: string | null;
  match_reason: string;
  name_similarity: string;
}

export default function DuplicatesPage() {
  const queryClient = useQueryClient();
  const [entityType, setEntityType] = useState<'leads' | 'contacts' | 'companies'>('leads');

  const dupsQuery = useQuery({
    queryKey: ['duplicates', entityType],
    queryFn: () =>
      apiFetch<{ duplicates: DuplicatePair[] }>(`/duplicates?entityType=${entityType}`),
  });

  const mergeMutation = useMutation({
    mutationFn: (pair: DuplicatePair) =>
      apiFetch('/duplicates/merge', {
        method: 'POST',
        body: JSON.stringify({
          entityType,
          primaryId: pair.primary_id,
          duplicateIds: [pair.duplicate_id],
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['duplicates', entityType] });
    },
  });

  return (
    <AppShell
      title="Duplicate Detection & Merge"
      subtitle="PostgreSQL trigram similarity and exact-match deduplication"
      actions={
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value as 'leads' | 'contacts' | 'companies')}
          className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
        >
          <option value="leads">Leads</option>
          <option value="contacts">Contacts</option>
          <option value="companies">Companies</option>
        </select>
      }
    >
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-semibold">Primary Record</th>
              <th className="px-5 py-3 font-semibold">Potential Duplicate</th>
              <th className="px-5 py-3 font-semibold">Match Signal</th>
              <th className="px-5 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {dupsQuery.data?.duplicates.map((pair) => (
              <tr key={`${pair.primary_id}-${pair.duplicate_id}`}>
                <td className="px-5 py-3.5">
                  <p className="font-medium text-slate-900">{pair.primary_name}</p>
                  <p className="text-xs text-slate-500">{pair.primary_email || '—'}</p>
                </td>
                <td className="px-5 py-3.5">
                  <p className="font-medium text-slate-900">{pair.duplicate_name}</p>
                  <p className="text-xs text-slate-500">{pair.duplicate_email || '—'}</p>
                </td>
                <td className="px-5 py-3.5">
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-medium">
                    {pair.match_reason} ({Math.round(Number(pair.name_similarity || 0) * 100)}%)
                  </span>
                </td>
                <td className="px-5 py-3.5">
                  <button
                    onClick={() => mergeMutation.mutate(pair)}
                    disabled={mergeMutation.isPending}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <GitMerge className="h-3.5 w-3.5" />
                    Merge into Primary
                  </button>
                </td>
              </tr>
            ))}
            {dupsQuery.data?.duplicates.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                  No duplicate {entityType} detected.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
