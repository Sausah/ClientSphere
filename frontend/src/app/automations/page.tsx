'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Plus, Power, Workflow } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';

interface AutomationRule {
  id: string;
  name: string;
  description: string | null;
  trigger_event: string;
  action_type: string;
  is_active: boolean;
  run_count: number;
  last_run_at: string | null;
}

export default function AutomationsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [triggerEvent, setTriggerEvent] = useState('lead.created');
  const [actionType, setActionType] = useState('create_task');
  const [taskTitle, setTaskTitle] = useState('Follow up with new inbound lead');

  const rulesQuery = useQuery({
    queryKey: ['automations'],
    queryFn: () => apiFetch<{ rules: AutomationRule[] }>('/automations'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          triggerEvent,
          actionType,
          actionConfig: actionType === 'create_task' ? { taskTitle, priority: 'high' } : {},
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automations'] });
      setName('');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/automations/${id}/toggle`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['automations'] }),
  });

  const triggerMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/automations/${id}/trigger`, {
        method: 'POST',
        body: JSON.stringify({ payload: { source: 'manual_test' } }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automations'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  return (
    <AppShell
      title="Workflow Automation Rules"
      subtitle="Event-driven BullMQ triggers for tasks, scoring, and external webhooks"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        className="bg-white p-6 rounded-2xl border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4"
      >
        <input
          required
          placeholder="Rule Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <select
          value={triggerEvent}
          onChange={(e) => setTriggerEvent(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="lead.created">On: Lead Created</option>
          <option value="lead.high_score">On: High-Score Lead (≥80)</option>
          <option value="opportunity.stage_changed">On: Opportunity Stage Changed</option>
          <option value="opportunity.won">On: Opportunity Won</option>
        </select>
        <select
          value={actionType}
          onChange={(e) => setActionType(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="create_task">Action: Create Follow-up Task</option>
          <option value="log_activity">Action: Log System Activity</option>
          <option value="adjust_score">Action: Adjust Lead Score (+10)</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create Rule
        </button>
        {actionType === 'create_task' && (
          <input
            placeholder="Task Title Template"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            className="md:col-span-4 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
        )}
      </form>

      <div className="space-y-3">
        {rulesQuery.data?.rules.map((rule) => (
          <div
            key={rule.id}
            className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                <Workflow className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">{rule.name}</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Trigger: <code>{rule.trigger_event}</code> → Action:{' '}
                  <code>{rule.action_type}</code> • Runs: {rule.run_count}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => triggerMutation.mutate(rule.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Run Now
              </button>
              <button
                onClick={() => toggleMutation.mutate(rule.id)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  rule.is_active
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {rule.is_active ? 'Active' : 'Paused'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
