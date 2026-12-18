'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ArrowRight, Bot, GitBranch, ShieldCheck, Workflow } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function HomePage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace('/dashboard');
    }
  }, [isLoading, isAuthenticated, router]);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <header className="border-b border-slate-800 px-8 py-4 flex items-center justify-between max-w-7xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-indigo-600 flex items-center justify-center font-bold">
            CS
          </div>
          <span className="text-lg font-bold tracking-tight">ClientSphere</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="px-4 py-2 text-sm font-medium text-slate-200 hover:text-white transition-colors"
          >
            Sign In
          </Link>
          <Link
            href="/register"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 transition-colors"
          >
            Create Organization
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-8 py-16 flex flex-col justify-center">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-medium mb-6">
            Enterprise CRM • Sales Pipelines • Agentic LangGraph AI
          </span>
          <h1 className="text-5xl font-extrabold tracking-tight leading-tight">
            Revenue Intelligence &amp; Autonomous Workflows for Modern Sales Teams
          </h1>
          <p className="text-lg text-slate-400 mt-5 leading-relaxed">
            ClientSphere unifies multi-tenant CRM, customizable Kanban pipelines, dynamic lead
            scoring, weighted forecasting, BullMQ workflow automation, and a pgvector RAG +
            LangGraph assistant with human-in-the-loop approvals.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold transition-colors"
            >
              Launch CRM Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 font-semibold transition-colors"
            >
              Register Tenant
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-5 mt-16">
          {[
            {
              icon: ShieldCheck,
              title: 'Multi-Tenant & RBAC',
              desc: 'JWT refresh-token rotation, 5 enterprise roles, and strict organization isolation.',
            },
            {
              icon: GitBranch,
              title: 'Pipeline & Forecasting',
              desc: 'Kanban stage transitions, opportunity teams, lead scoring, and weighted forecasts.',
            },
            {
              icon: Workflow,
              title: 'BullMQ Automations',
              desc: 'Event-driven rules, CSV deduplication, webhooks, and immutable audit trails.',
            },
            {
              icon: Bot,
              title: 'LangGraph + pgvector',
              desc: 'Tenant-aware RAG citations, streaming assistant, and human approval checkpoints.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800"
              >
                <Icon className="h-6 w-6 text-indigo-400 mb-3" />
                <h3 className="font-semibold text-white">{card.title}</h3>
                <p className="text-sm text-slate-400 mt-1.5">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
