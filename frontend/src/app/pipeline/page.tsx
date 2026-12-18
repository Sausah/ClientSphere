'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/app-shell';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Stage {
  id: string;
  name: string;
  position: number;
  probability: number;
  color: string;
  is_closed_won: boolean;
  is_closed_lost: boolean;
}

interface BoardOpportunity {
  id: string;
  name: string;
  company_name: string | null;
  stage_id: string;
  amount: string;
  probability: number;
  owner_name: string | null;
  status: string;
}

interface BoardResponse {
  pipeline: { id: string; name: string; description: string | null };
  stages: Stage[];
  opportunities: BoardOpportunity[];
}

export default function PipelineBoardPage() {
  const { hasRole } = useAuth();
  const queryClient = useQueryClient();
  const [draggedOppId, setDraggedOppId] = useState<string | null>(null);
  const canMove = hasRole('admin', 'sales_manager', 'sales_rep');

  const boardQuery = useQuery({
    queryKey: ['pipeline-board'],
    queryFn: () => apiFetch<BoardResponse>('/pipelines/board'),
  });

  const moveMutation = useMutation({
    mutationFn: ({ oppId, stageId }: { oppId: string; stageId: string }) =>
      apiFetch(`/opportunities/${oppId}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ stageId }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pipeline-board'] });
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
    },
  });

  const board = boardQuery.data;

  return (
    <AppShell
      title={board?.pipeline.name || 'Sales Pipeline Kanban'}
      subtitle="Drag deals across stages or use quick stage selector to update weighted forecast"
    >
      {boardQuery.isLoading && <p className="text-sm text-slate-500">Loading pipeline board...</p>}

      {board && (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {board.stages.map((stage) => {
            const stageOpps = board.opportunities.filter((o) => o.stage_id === stage.id);
            const totalValue = stageOpps.reduce((sum, o) => sum + Number(o.amount || 0), 0);

            return (
              <div
                key={stage.id}
                onDragOver={(e) => {
                  if (canMove) e.preventDefault();
                }}
                onDrop={() => {
                  if (canMove && draggedOppId) {
                    moveMutation.mutate({ oppId: draggedOppId, stageId: stage.id });
                    setDraggedOppId(null);
                  }
                }}
                className="w-72 shrink-0 bg-slate-100 rounded-2xl p-3.5 border border-slate-200 flex flex-col"
              >
                <div className="flex items-center justify-between mb-3 px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: stage.color }}
                    />
                    <h3 className="text-sm font-bold text-slate-800">{stage.name}</h3>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    {stage.probability}%
                  </span>
                </div>

                <div className="text-xs font-medium text-slate-500 mb-3 px-1">
                  {stageOpps.length} deals • ${totalValue.toLocaleString()}
                </div>

                <div className="space-y-3 flex-1 min-h-[200px]">
                  {stageOpps.map((opp) => (
                    <div
                      key={opp.id}
                      draggable={canMove}
                      onDragStart={() => setDraggedOppId(opp.id)}
                      className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs hover:border-indigo-300 transition-colors"
                    >
                      <p className="text-sm font-semibold text-slate-900">{opp.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {opp.company_name || 'Direct Account'}
                      </p>
                      <div className="flex items-center justify-between mt-3">
                        <span className="text-sm font-bold text-indigo-600">
                          ${Number(opp.amount).toLocaleString()}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {opp.owner_name || 'Unassigned'}
                        </span>
                      </div>
                      {canMove && (
                        <select
                          aria-label={`Move ${opp.name} stage`}
                          value={opp.stage_id}
                          onChange={(e) =>
                            moveMutation.mutate({ oppId: opp.id, stageId: e.target.value })
                          }
                          className="mt-2.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs bg-slate-50"
                        >
                          {board.stages.map((s) => (
                            <option key={s.id} value={s.id}>
                              Move to: {s.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
