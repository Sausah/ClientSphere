'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Database, ShieldCheck, Sparkles, X } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { AI_BASE_URL, getAccessToken } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface SourceRef {
  source_type: string;
  source_id: string;
  title: string;
  similarity: number;
  snippet?: string;
}

interface LeadRecommendation {
  id: string;
  name: string;
  company_name: string | null;
  score: number;
  estimated_value: number;
  priority_rank: number;
  recommended_action: string;
}

interface AgentApproval {
  id: string;
  thread_id: string;
  tool_name: string;
  tool_args: Record<string, unknown>;
  rationale: string;
  status: string;
  created_at: string;
}

async function aiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${AI_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `AI request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export default function AIAssistantPage() {
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();

  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'rag_stream' | 'agent'>('rag_stream');
  const [streamingText, setStreamingText] = useState('');
  const [sources, setSources] = useState<SourceRef[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const recsQuery = useQuery({
    queryKey: ['ai-lead-recs'],
    queryFn: () =>
      aiFetch<{ recommendations: LeadRecommendation[] }>('/ai/recommendations/leads'),
  });

  const approvalsQuery = useQuery({
    queryKey: ['ai-approvals'],
    queryFn: () => aiFetch<{ approvals: AgentApproval[] }>('/ai/agent/approvals'),
  });

  const ingestMutation = useMutation({
    mutationFn: () => aiFetch<{ ingested: Record<string, number> }>('/ai/ingest', { method: 'POST' }),
    onSuccess: (res) => {
      setStatusNote(
        `Indexed CRM records into pgvector: ${Object.entries(res.ingested)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')}`
      );
    },
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      aiFetch(`/ai/agent/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-approvals'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setStatusNote(null);
    setStreamingText('');
    setSources([]);

    if (mode === 'agent') {
      setIsStreaming(true);
      try {
        const res = await aiFetch<{
          answer: string;
          sources: SourceRef[];
          requires_approval: boolean;
          injection_blocked: boolean;
        }>('/ai/agent/run', {
          method: 'POST',
          body: JSON.stringify({ message: prompt }),
        });
        setStreamingText(res.answer);
        setSources(res.sources || []);
        if (res.requires_approval) {
          queryClient.invalidateQueries({ queryKey: ['ai-approvals'] });
        }
      } catch (err) {
        setStatusNote(err instanceof Error ? err.message : 'Agent run failed');
      } finally {
        setIsStreaming(false);
      }
      return;
    }

    // SSE Streaming Copilot
    setIsStreaming(true);
    try {
      const token = getAccessToken();
      const resp = await fetch(`${AI_BASE_URL}/ai/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ message: prompt }),
      });

      const reader = resp.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) return;

      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data:')) continue;
          const data = JSON.parse(line.slice(5).trim());
          if (data.type === 'meta') {
            setSources(data.sources || []);
            if (data.degraded_reason) setStatusNote(data.degraded_reason);
          } else if (data.type === 'token') {
            setStreamingText((prev) => prev + data.content);
          } else if (data.type === 'error') {
            setStreamingText(data.content);
          }
        }
      }
    } catch (err) {
      setStatusNote(
        err instanceof Error
          ? err.message
          : 'AI service unavailable (graceful degradation active).'
      );
    } finally {
      setIsStreaming(false);
    }
  }

  return (
    <AppShell
      title="AI Copilot & LangGraph Agent"
      subtitle="Tenant- and role-aware pgvector RAG with streaming answers and HITL approval gating"
      actions={
        hasRole('admin', 'sales_manager', 'marketing') ? (
          <button
            onClick={() => ingestMutation.mutate()}
            disabled={ingestMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Database className="h-4 w-4" />
            {ingestMutation.isPending ? 'Indexing...' : 'Sync CRM to pgvector'}
          </button>
        ) : null
      }
    >
      {statusNote && (
        <div className="mb-5 p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-sm">
          {statusNote}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-indigo-600" />
                <h2 className="text-lg font-bold text-slate-900">Ask ClientSphere AI</h2>
              </div>
              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setMode('rag_stream')}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    mode === 'rag_stream' ? 'bg-white shadow-xs text-indigo-600' : 'text-slate-600'
                  }`}
                >
                  Streaming RAG Chat
                </button>
                <button
                  type="button"
                  onClick={() => setMode('agent')}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    mode === 'agent' ? 'bg-white shadow-xs text-indigo-600' : 'text-slate-600'
                  }`}
                >
                  LangGraph Agent
                </button>
              </div>
            </div>

            <form onSubmit={handleRun} className="flex gap-3">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  mode === 'rag_stream'
                    ? 'Ask about deals, leads, or account history...'
                    : 'e.g. "Create task to follow up with Oliver Grant"'
                }
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                disabled={isStreaming}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
              >
                {isStreaming ? 'Thinking...' : 'Run'}
              </button>
            </form>

            {streamingText && (
              <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed">
                {streamingText}
              </div>
            )}

            {sources.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  Verified Source Citations (pgvector)
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {sources.map((s) => (
                    <div
                      key={`${s.source_type}-${s.source_id}`}
                      className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                    >
                      <p className="font-semibold text-slate-900">{s.title}</p>
                      <p className="text-slate-500 mt-0.5">
                        {s.source_type} • Similarity: {(s.similarity * 100).toFixed(1)}%
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <div className="flex items-center gap-2 mb-4">
              <ShieldCheck className="h-5 w-5 text-amber-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Agent Human-in-the-Loop Approval Queue
              </h2>
            </div>

            <div className="space-y-3">
              {approvalsQuery.data?.approvals.map((ap) => (
                <div
                  key={ap.id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Tool: <code>{ap.tool_name}</code>
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{ap.rationale}</p>
                    <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-medium capitalize">
                      {ap.status}
                    </span>
                  </div>

                  {ap.status === 'pending' && hasRole('admin', 'sales_manager') && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => decideMutation.mutate({ id: ap.id, decision: 'approved' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        onClick={() => decideMutation.mutate({ id: ap.id, decision: 'rejected' })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {approvalsQuery.data?.approvals.length === 0 && (
                <p className="text-sm text-slate-500">No agent approval requests yet.</p>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Lead Recommendations</h2>
          </div>
          <div className="space-y-3">
            {recsQuery.data?.recommendations.map((rec) => (
              <div key={rec.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-sm text-slate-900">{rec.name}</p>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                    Score {rec.score}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {rec.company_name || 'Direct'} • ${rec.estimated_value.toLocaleString()}
                </p>
                <p className="text-xs text-indigo-700 font-medium mt-2">
                  {rec.recommended_action}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
