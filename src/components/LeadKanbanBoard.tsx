import { useState, type DragEvent, type FormEvent } from 'react';
import { GripVertical, Lock, Trash2, X } from 'lucide-react';
import {
  calculateStageBudgetTotal,
  getLeadSourceLabel,
  getLeadStatusLabel,
  groupLeadsByStage,
  LEAD_STATUSES,
  type LeadRecord,
  type LeadStatus,
} from '../lib/leads';
import { formatPkr } from '../lib/rbac';

interface LeadKanbanBoardProps {
  leads: LeadRecord[];
  activeStatusFilter: 'all' | LeadStatus;
  isConnected: boolean;
  isAdmin?: boolean;
  onMoveStage: (lead: LeadRecord, nextStatus: LeadStatus, lostReason?: string) => Promise<void>;
  onDeleteLead: (lead: LeadRecord) => Promise<void>;
}

const STAGE_ACCENT: Record<LeadStatus, string> = {
  new: 'border-t-slate-500',
  contacted: 'border-t-sky-600',
  interested: 'border-t-teal-600',
  test_drive: 'border-t-amber-600',
  negotiating: 'border-t-indigo-600',
  sold: 'border-t-emerald-600',
  lost: 'border-t-rose-600',
};

const QUICK_LOST_REASONS = [
  'Price / budget mismatch',
  'Bought from another showroom',
  'Financing declined',
  'Unresponsive after follow-ups',
] as const;

export function LeadKanbanBoard({
  leads,
  activeStatusFilter,
  isConnected,
  isAdmin = false,
  onMoveStage,
  onDeleteLead,
}: LeadKanbanBoardProps) {
  const grouped = groupLeadsByStage(leads);
  const visibleStages =
    activeStatusFilter === 'all'
      ? LEAD_STATUSES
      : LEAD_STATUSES.filter((st) => st.value === activeStatusFilter);

  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStatus | null>(null);
  const [movingLeadId, setMovingLeadId] = useState<string | null>(null);

  // Lost Reason modal state
  const [pendingLostLead, setPendingLostLead] = useState<LeadRecord | null>(null);
  const [lostReasonInput, setLostReasonInput] = useState('');
  const [lostModalError, setLostModalError] = useState<string | null>(null);

  function requestStageMove(lead: LeadRecord, nextStatus: LeadStatus) {
    if (!isConnected || lead.status === nextStatus) return;
    if (lead.status === 'sold' && !isAdmin) return;

    if (nextStatus === 'lost' && lead.lostReason.trim().length < 2) {
      setPendingLostLead(lead);
      setLostReasonInput('');
      setLostModalError(null);
      return;
    }

    setMovingLeadId(lead.id);
    void onMoveStage(lead, nextStatus, nextStatus === 'lost' ? lead.lostReason : '').finally(() => {
      setMovingLeadId((cur) => (cur === lead.id ? null : cur));
    });
  }

  function handleDragStart(e: DragEvent<HTMLElement>, lead: LeadRecord) {
    if (!isConnected || (lead.status === 'sold' && !isAdmin)) {
      e.preventDefault();
      return;
    }
    setDraggingLeadId(lead.id);
    e.dataTransfer.setData('text/plain', lead.id);
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleDragEnd() {
    setDraggingLeadId(null);
    setDragOverStage(null);
  }

  function handleColumnDragOver(e: DragEvent<HTMLElement>, stage: LeadStatus) {
    if (!isConnected) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  }

  function handleColumnDrop(e: DragEvent<HTMLElement>, targetStage: LeadStatus) {
    e.preventDefault();
    const droppedId = e.dataTransfer.getData('text/plain') || draggingLeadId;
    setDraggingLeadId(null);
    setDragOverStage(null);

    if (!droppedId || !isConnected) return;
    const lead = leads.find((l) => l.id === droppedId);
    if (!lead) return;
    requestStageMove(lead, targetStage);
  }

  function handleConfirmLostReason(e: FormEvent) {
    e.preventDefault();
    if (!pendingLostLead) return;
    const trimmed = lostReasonInput.trim();
    if (trimmed.length < 2) {
      setLostModalError('Please enter at least 2 characters explaining why the deal was lost.');
      return;
    }
    const targetLead = pendingLostLead;
    setPendingLostLead(null);
    setLostModalError(null);
    setMovingLeadId(targetLead.id);
    void onMoveStage(targetLead, 'lost', trimmed).finally(() => {
      setMovingLeadId((cur) => (cur === targetLead.id ? null : cur));
    });
  }

  return (
    <div className="space-y-3">
      <div
        className="flex gap-3 overflow-x-auto pb-3 items-stretch"
        role="region"
        aria-label="Sales pipeline Kanban board"
      >
        {visibleStages.map((stage) => {
          const stageLeads = grouped[stage.value];
          const stageBudget = calculateStageBudgetTotal(stageLeads);
          const isDropTarget = dragOverStage === stage.value;

          return (
            <section
              key={stage.value}
              aria-label={`${stage.label} stage`}
              onDragOver={(e) => handleColumnDragOver(e, stage.value)}
              onDragLeave={() => {
                if (dragOverStage === stage.value) setDragOverStage(null);
              }}
              onDrop={(e) => handleColumnDrop(e, stage.value)}
              className={`w-[248px] shrink-0 rounded-xl bg-slate-100/80 border-t-2 ${STAGE_ACCENT[stage.value]} p-3 flex flex-col min-h-[340px] transition-colors ${
                isDropTarget ? 'ring-2 ring-teal-600 bg-teal-50/50' : ''
              }`}
            >
              {/* Column Header */}
              <header className="flex items-start justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200/80">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 truncate">
                      {stage.label}
                    </h2>
                    <span className="text-xs font-mono tabular-nums font-medium text-slate-500">
                      {stageLeads.length}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
                    {formatPkr(stageBudget)}
                  </p>
                </div>
              </header>

              {/* Column Cards */}
              <div className="flex-1 space-y-2.5">
                {stageLeads.length === 0 ? (
                  <div className="py-10 px-3 text-center">
                    <p className="text-xs text-slate-400">
                      No leads in {stage.label}
                    </p>
                  </div>
                ) : (
                  stageLeads.map((lead) => {
                    const isLocked = lead.status === 'sold' && !isAdmin;
                    const isDragging = draggingLeadId === lead.id;
                    const isBusy = movingLeadId === lead.id;

                    return (
                      <article
                        key={lead.id}
                        draggable={isConnected && !isLocked}
                        onDragStart={(e) => handleDragStart(e, lead)}
                        onDragEnd={handleDragEnd}
                        className={`bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5 transition-opacity ${
                          isConnected && !isLocked ? 'cursor-grab active:cursor-grabbing' : ''
                        } ${isDragging || isBusy ? 'opacity-50' : 'opacity-100'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-slate-900 truncate">
                              {lead.name}
                            </h3>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              <span className="font-mono tabular-nums">{lead.phone}</span> ·{' '}
                              {getLeadSourceLabel(lead.source)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isConnected && !isLocked && (
                              <GripVertical
                                className="w-4 h-4 text-slate-300"
                                aria-hidden="true"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => void onDeleteLead(lead)}
                              aria-label={`Delete lead ${lead.name}`}
                              className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <p className="text-xs font-medium text-slate-800 truncate">
                            {lead.carInterest}
                          </p>
                          <p className="text-xs font-mono tabular-nums font-semibold text-teal-800">
                            {formatPkr(lead.budget)}
                          </p>
                        </div>

                        {lead.status === 'lost' && lead.lostReason ? (
                          <p className="text-[11px] text-rose-700 line-clamp-2">
                            Reason: {lead.lostReason}
                          </p>
                        ) : lead.notes ? (
                          <p className="text-[11px] text-slate-600 line-clamp-2">{lead.notes}</p>
                        ) : null}

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          {isLocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              Deal finalized
                            </span>
                          ) : (
                            <select
                              aria-label={`Move ${lead.name} to stage`}
                              value={lead.status}
                              disabled={!isConnected || isBusy}
                              onChange={(e) =>
                                requestStageMove(lead, e.target.value as LeadStatus)
                              }
                              className="w-full px-2 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:opacity-60"
                            >
                              {LEAD_STATUSES.map((st) => (
                                <option key={st.value} value={st.value}>
                                  {getLeadStatusLabel(st.value)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Lost Reason Modal */}
      {pendingLostLead && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lost-reason-modal-title"
        >
          <form
            onSubmit={handleConfirmLostReason}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="lost-reason-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Mark {pendingLostLead.name} as Lost
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Recording why a buyer didn&apos;t close helps improve dealership follow-up.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingLostLead(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600">Quick reasons</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_LOST_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setLostReasonInput(preset);
                      setLostModalError(null);
                    }}
                    className="px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="modal-lost-reason"
                className="block text-sm font-medium text-slate-700"
              >
                Lost Reason (Required)
              </label>
              <input
                id="modal-lost-reason"
                type="text"
                required
                minLength={2}
                maxLength={240}
                autoFocus
                value={lostReasonInput}
                onChange={(e) => {
                  setLostReasonInput(e.target.value);
                  setLostModalError(null);
                }}
                placeholder="Customer bought a Corolla from another dealer"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {lostModalError && (
                <p className="text-xs text-red-600" role="alert">
                  {lostModalError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingLostLead(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors"
              >
                Confirm Lost
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
