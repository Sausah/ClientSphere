'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plug, Send } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';

interface Integration {
  id: string;
  provider: string;
  name: string;
  endpoint_url: string | null;
  has_secret: boolean;
  is_active: boolean;
  created_at: string;
}

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('slack_sandbox');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [lastResult, setLastResult] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['integrations'],
    queryFn: () => apiFetch<{ integrations: Integration[] }>('/integrations'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/integrations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          provider,
          endpointUrl: endpointUrl || null,
          signingSecret: 'sandbox_hmac_key',
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      setName('');
      setEndpointUrl('');
    },
  });

  const testMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ delivery: { status: string; response_status: number; response_body: string } }>(
        `/integrations/${id}/test`,
        {
          method: 'POST',
          body: JSON.stringify({
            eventType: 'crm.sandbox_test',
            payload: { source: 'ClientSphere UI', status: 'ok' },
          }),
        }
      ),
    onSuccess: (res) => {
      setLastResult(
        `Delivery ${res.delivery.status} (HTTP ${res.delivery.response_status}): ${res.delivery.response_body}`
      );
    },
  });

  return (
    <AppShell
      title="External Integrations & Sandbox Connectors"
      subtitle="Configure HMAC-signed outbound webhooks and Slack, Email, or Calendar sandboxes"
    >
      {lastResult && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-mono">
          {lastResult}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        className="bg-white p-6 rounded-2xl border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4"
      >
        <input
          required
          placeholder="Connector Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="slack_sandbox">Slack Sandbox Connector</option>
          <option value="email_sandbox">Email SMTP Sandbox</option>
          <option value="calendar_sandbox">Calendar Sync Sandbox</option>
          <option value="webhook">Outbound HTTP Webhook</option>
        </select>
        <input
          placeholder="Webhook URL (optional for sandbox)"
          value={endpointUrl}
          onChange={(e) => setEndpointUrl(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
        >
          Add Integration
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {listQuery.data?.integrations.map((intg) => (
          <div
            key={intg.id}
            className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-slate-100 text-slate-700">
                <Plug className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">{intg.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provider: <code>{intg.provider}</code>
                  {intg.has_secret ? ' • HMAC Signed' : ''}
                </p>
              </div>
            </div>

            <button
              onClick={() => testMutation.mutate(intg.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Test Delivery
            </button>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
