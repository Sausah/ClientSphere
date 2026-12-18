'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiError } from '@/lib/api';

interface CsvImportHistory {
  id: string;
  entity_type: string;
  filename: string;
  total_rows: number;
  imported_count: number;
  duplicate_count: number;
  error_count: number;
  created_at: string;
}

const SAMPLE_CSV = `first_name,last_name,email,company_name,job_title,estimated_value
Hannah,Abbott,hannah@aurora-cloud.example,Aurora Cloud,VP Product,65000
Lucas,Meyer,lucas@nexus-bio.example,Nexus Bio,Head of Data,42000`;

export default function CsvImportsPage() {
  const queryClient = useQueryClient();
  const [entityType, setEntityType] = useState<'leads' | 'contacts'>('leads');
  const [filename, setFilename] = useState('enterprise_prospects.csv');
  const [csvContent, setCsvContent] = useState(SAMPLE_CSV);
  const [lastReport, setLastReport] = useState<{
    totalRows: number;
    importedCount: number;
    duplicateCount: number;
    errorCount: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const historyQuery = useQuery({
    queryKey: ['csv-imports'],
    queryFn: () => apiFetch<{ imports: CsvImportHistory[] }>('/imports/csv'),
  });

  const importMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        report: {
          totalRows: number;
          importedCount: number;
          duplicateCount: number;
          errorCount: number;
        };
      }>('/imports/csv', {
        method: 'POST',
        body: JSON.stringify({ entityType, filename, csvContent, skipDuplicates: true }),
      }),
    onSuccess: (res) => {
      setLastReport(res.report);
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['csv-imports'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Import failed'),
  });

  return (
    <AppShell
      title="CSV Data Import"
      subtitle="Bulk ingest Leads or Contacts with duplicate prevention and row-level validation"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            importMutation.mutate();
          }}
          className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
        >
          <h2 className="text-lg font-bold text-slate-900">Upload / Paste CSV</h2>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{errorMsg}</div>
          )}

          {lastReport && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
              Imported <strong>{lastReport.importedCount}</strong> of{' '}
              <strong>{lastReport.totalRows}</strong> rows (Skipped duplicates:{' '}
              {lastReport.duplicateCount}, Errors: {lastReport.errorCount}).
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as 'leads' | 'contacts')}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            >
              <option value="leads">Import Leads</option>
              <option value="contacts">Import Contacts</option>
            </select>
            <input
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              placeholder="Filename"
            />
          </div>

          <textarea
            rows={8}
            value={csvContent}
            onChange={(e) => setCsvContent(e.target.value)}
            className="w-full p-3.5 rounded-xl border border-slate-300 font-mono text-xs"
          />

          <button
            type="submit"
            disabled={importMutation.isPending}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            {importMutation.isPending ? 'Importing...' : 'Run CSV Import'}
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Import History</h2>
          <div className="space-y-3">
            {historyQuery.data?.imports.map((imp) => (
              <div key={imp.id} className="p-3.5 rounded-xl border border-slate-200 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{imp.filename}</span>
                  <span className="text-xs uppercase px-2 py-0.5 rounded bg-slate-100">
                    {imp.entity_type}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Imported {imp.imported_count}/{imp.total_rows} • Duplicates: {imp.duplicate_count} •
                  Errors: {imp.error_count}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
