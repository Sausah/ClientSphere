'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Plus } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';
import { PaginatedResponse } from '@/lib/types';

interface Task {
  id: string;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  due_date: string | null;
  assigned_to_name: string | null;
}

interface ActivityItem {
  id: string;
  entity_type: string;
  activity_type: string;
  subject: string;
  body: string | null;
  occurred_at: string;
  created_by_name: string | null;
}

export default function TasksAndActivitiesPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('high');
  const [dueDate, setDueDate] = useState('');

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => apiFetch<PaginatedResponse<Task>>('/tasks?limit=50'),
  });

  const activitiesQuery = useQuery({
    queryKey: ['activities'],
    queryFn: () => apiFetch<PaginatedResponse<ActivityItem>>('/activities?limit=30'),
  });

  const createTaskMutation = useMutation({
    mutationFn: () =>
      apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          priority,
          dueDate: dueDate ? new Date(dueDate).toISOString() : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setTitle('');
      setDueDate('');
    },
  });

  const completeTaskMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/tasks/${id}/complete`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['activities'] });
    },
  });

  return (
    <AppShell
      title="Activities & Follow-up Tasks"
      subtitle="Track calls, emails, meetings, and overdue follow-ups across deals"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Tasks &amp; Follow-ups</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTaskMutation.mutate();
            }}
            className="flex flex-wrap gap-2 mb-5"
          >
            <input
              required
              placeholder="New follow-up task..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          <div className="space-y-2.5">
            {tasksQuery.data?.items.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200"
              >
                <div>
                  <p
                    className={`text-sm font-medium ${
                      task.status === 'completed'
                        ? 'line-through text-slate-400'
                        : 'text-slate-900'
                    }`}
                  >
                    {task.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Priority: <span className="capitalize">{task.priority}</span> • Assigned:{' '}
                    {task.assigned_to_name || 'Unassigned'}
                  </p>
                </div>
                {task.status !== 'completed' ? (
                  <button
                    onClick={() => completeTaskMutation.mutate(task.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Complete
                  </button>
                ) : (
                  <span className="text-xs font-medium text-emerald-600">Done</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Recent Activity Timeline</h2>
          <div className="space-y-3">
            {activitiesQuery.data?.items.map((act) => (
              <div
                key={act.id}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-indigo-600">
                    {act.activity_type} • {act.entity_type}
                  </span>
                  <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {new Date(act.occurred_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 mt-1">{act.subject}</p>
                {act.body && <p className="text-xs text-slate-600 mt-1">{act.body}</p>}
              </div>
            ))}
            {activitiesQuery.data?.items.length === 0 && (
              <p className="text-sm text-slate-500">No activities recorded yet.</p>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
