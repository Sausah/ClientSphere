'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { OrganizationUser, PaginatedResponse, UserRole } from '@/lib/types';
import { UserPlus } from 'lucide-react';

const ROLES: UserRole[] = ['admin', 'sales_manager', 'sales_rep', 'marketing', 'support'];

export default function UsersSettingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [showCreate, setShowCreate] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('sales_rep');
  const [formError, setFormError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users', search, roleFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (search) params.set('search', search);
      if (roleFilter) params.set('role', roleFilter);
      return apiFetch<PaginatedResponse<OrganizationUser>>(`/users?${params.toString()}`);
    },
    enabled: user?.role === 'admin' || user?.role === 'sales_manager',
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/users', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password, role }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setFormError(null);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Failed to create user');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; role?: UserRole; isActive?: boolean }) =>
      apiFetch(`/users/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: payload.role, isActive: payload.isActive }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const canManage = user?.role === 'admin';

  return (
    <AppShell
      title="Team & RBAC Management"
      subtitle="Manage tenant users, role assignments, and account status"
      actions={
        canManage ? (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Invite Team Member
          </button>
        ) : null
      }
    >
      {user?.role !== 'admin' && user?.role !== 'sales_manager' ? (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 text-sm">
          Only Admins and Sales Managers can view team members.
        </div>
      ) : (
        <>
          {showCreate && canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="bg-white p-6 rounded-2xl border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4"
            >
              {formError && (
                <div className="md:col-span-4 text-sm text-red-600 bg-red-50 p-3 rounded-lg">
                  {formError}
                </div>
              )}
              <input
                type="text"
                required
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Temp Password (min 8)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <div className="flex gap-2">
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Search by name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm w-64"
              />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              >
                <option value="">All Roles</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">Member</th>
                  <th className="px-5 py-3 font-semibold">Email</th>
                  <th className="px-5 py-3 font-semibold">Role</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersQuery.data?.items.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5 font-medium text-slate-900">{member.full_name}</td>
                    <td className="px-5 py-3.5 text-slate-600">{member.email}</td>
                    <td className="px-5 py-3.5">
                      {canManage ? (
                        <select
                          aria-label={`Role for ${member.email}`}
                          value={member.role}
                          onChange={(e) =>
                            updateMutation.mutate({
                              id: member.id,
                              role: e.target.value as UserRole,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium">
                          {member.role}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {canManage ? (
                        <button
                          onClick={() =>
                            updateMutation.mutate({
                              id: member.id,
                              isActive: !member.is_active,
                            })
                          }
                          className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                            member.is_active
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {member.is_active ? 'Active' : 'Disabled'}
                        </button>
                      ) : (
                        <span>{member.is_active ? 'Active' : 'Disabled'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AppShell>
  );
}
