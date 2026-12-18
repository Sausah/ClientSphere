'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useState } from 'react';
import { AlertCircle, KeyRound, Lock, Mail } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

const DEMO_ROLES = [
  { role: 'Admin', email: 'admin@acme.clientsphere.local' },
  { role: 'Sales Manager', email: 'manager@acme.clientsphere.local' },
  { role: 'Sales Rep', email: 'rep@acme.clientsphere.local' },
  { role: 'Marketing', email: 'marketing@acme.clientsphere.local' },
  { role: 'Support', email: 'support@acme.clientsphere.local' },
];

function LoginContent() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/dashboard';
  const isExpired = searchParams.get('expired') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    isExpired ? 'Your session expired. Please sign in again.' : null
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.push(redirectTo);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to sign in. Please check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-5 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="md:col-span-3 p-8 md:p-10">
          <div className="flex items-center gap-2.5 mb-8">
            <div className="h-9 w-9 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white">
              CS
            </div>
            <span className="text-xl font-bold text-slate-900">ClientSphere</span>
          </div>

          <h1 className="text-2xl font-bold text-slate-900">Sign in to your workspace</h1>
          <p className="text-sm text-slate-500 mt-1">
            Access your multi-tenant CRM, pipeline, and AI assistant.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-sm text-slate-500">
            Need a new tenant workspace?{' '}
            <Link href="/register" className="font-semibold text-indigo-600 hover:text-indigo-500">
              Create organization
            </Link>
          </p>
        </div>

        <div className="md:col-span-2 bg-slate-950 text-slate-100 p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
              <KeyRound className="h-4 w-4" />
              Seeded Demo Accounts
            </div>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Click any seeded Acme Global Corp role below to populate its email, then enter the
              local <code className="text-slate-200">DEMO_SEED_PASSWORD</code> configured in your{' '}
              <code className="text-slate-200">.env</code> (see <code className="text-slate-200">docs/DEMO_LOGIN.md</code>).
            </p>

            <div className="mt-5 space-y-2">
              {DEMO_ROLES.map((item) => (
                <button
                  key={item.email}
                  type="button"
                  onClick={() => setEmail(item.email)}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-semibold text-indigo-300">{item.role}</p>
                  <p className="text-xs text-slate-300 truncate">{item.email}</p>
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 mt-6">
            JWT access + rotating HttpOnly refresh tokens with reuse detection enabled.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <LoginContent />
    </Suspense>
  );
}
