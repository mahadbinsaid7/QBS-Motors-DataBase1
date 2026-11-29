import { useEffect, useState, type FormEvent } from 'react';
import { signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { CarFront, Kanban, List, LogIn, LogOut, Plus, Search, Trash2, X } from 'lucide-react';
import { auth, db, googleAuthProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { UI_TEXT } from '../lib/i18n';
import {
  countLeadsByStatus,
  filterLeads,
  getLeadSourceLabel,
  getLeadStatusLabel,
  LEAD_SOURCES,
  LEAD_STATUSES,
  sanitizeLeadPayload,
  validateStageTransition,
  type LeadRecord,
  type LeadSource,
  type LeadStatus,
} from '../lib/leads';
import { formatPkr } from '../lib/rbac';
import type { Language, Tenant } from '../lib/types';
import { LeadKanbanBoard } from './LeadKanbanBoard';

interface LeadManagementPanelProps {
  lang: Language;
  tenant: Tenant;
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
}

function toMillis(val: unknown): number {
  if (val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

export function LeadManagementPanel({
  lang,
  tenant,
  firebaseUser,
  authReady,
}: LeadManagementPanelProps) {
  const t = UI_TEXT[lang];

  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | LeadSource>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [showForm, setShowForm] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [source, setSource] = useState<LeadSource>('whatsapp');
  const [carInterest, setCarInterest] = useState('');
  const [budget, setBudget] = useState('');
  const [status, setStatus] = useState<LeadStatus>('new');
  const [lostReason, setLostReason] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [firestoreFatalError, setFirestoreFatalError] = useState<Error | null>(null);

  if (firestoreFatalError) {
    throw firestoreFatalError;
  }

  function reportFirestoreFailure(
    err: unknown,
    operationType: OperationType,
    path: string,
    fallbackMessage: string
  ) {
    try {
      handleFirestoreError(err, operationType, path);
    } catch (wrapped) {
      setError(fallbackMessage);
      if (
        wrapped instanceof Error &&
        wrapped.message.includes('Missing or insufficient permissions')
      ) {
        setFirestoreFatalError(wrapped);
      }
    }
  }

  // Sync authenticated user profile document on sign-in
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let active = true;

    async function syncUserDoc(u: FirebaseUser) {
      const userPath = `users/${u.uid}`;
      try {
        const userRef = doc(db, 'users', u.uid);
        const snap = await getDoc(userRef);
        if (!active) return;

        const safeDisplayName =
          (u.displayName ?? '').trim().slice(0, 100) || 'Dealership User';
        const safeEmail = (u.email ?? '').trim().slice(0, 160) || 'user@leadpilot.pk';

        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: u.uid,
            email: safeEmail,
            displayName: safeDisplayName,
            tenantId: tenant.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, {
            displayName: safeDisplayName,
            tenantId: tenant.id,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        if (!active) return;
        reportFirestoreFailure(
          err,
          OperationType.WRITE,
          userPath,
          'Could not sync your Google profile with Firestore.'
        );
      }
    }

    void syncUserDoc(firebaseUser);
    return () => {
      active = false;
    };
  }, [authReady, firebaseUser, tenant.id]);

  // Attach real-time Firestore listener ONLY after Firebase Auth is ready and signed in
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setLeads([]);
      setLoadingLeads(false);
      return;
    }

    setLoadingLeads(true);
    const leadsQuery = query(
      collection(db, 'leads'),
      where('ownerUid', '==', firebaseUser.uid)
    );

    const unsubscribe = onSnapshot(
      leadsQuery,
      (snapshot) => {
        const items: LeadRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            ownerUid: String(data.ownerUid ?? ''),
            tenantId: String(data.tenantId ?? ''),
            name: String(data.name ?? ''),
            phone: String(data.phone ?? ''),
            source: (data.source as LeadSource) ?? 'whatsapp',
            carInterest: String(data.carInterest ?? ''),
            budget: Number(data.budget ?? 0),
            status: (data.status as LeadStatus) ?? 'new',
            lostReason: String(data.lostReason ?? ''),
            notes: String(data.notes ?? ''),
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setLeads(items);
        setLoadingLeads(false);
      },
      (err) => {
        setLoadingLeads(false);
        reportFirestoreFailure(
          err,
          OperationType.LIST,
          'leads',
          'Unable to sync leads with Firestore right now.'
        );
      }
    );

    return () => unsubscribe();
  }, [authReady, firebaseUser]);

  async function handleGoogleSignIn() {
    setError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleGoogleSignOut() {
    setError(null);
    await signOut(auth);
  }

  async function handleAddLead(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    let sanitized;
    try {
      sanitized = sanitizeLeadPayload({
        name,
        phone,
        source,
        carInterest,
        budget,
        status,
        lostReason,
        notes,
      });
    } catch (err) {
      if (err && typeof err === 'object' && 'issues' in err) {
        const issues = (err as { issues: Array<{ message: string }> }).issues;
        setError(issues[0]?.message ?? 'Please check the lead fields.');
      } else {
        setError(err instanceof Error ? err.message : 'Invalid lead input.');
      }
      return;
    }

    if (!firebaseUser) {
      setError('Sign in with Google above to save leads to your cloud workspace.');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'leads'), {
        ownerUid: firebaseUser.uid,
        tenantId: tenant.id,
        name: sanitized.name,
        phone: sanitized.phone,
        source: sanitized.source,
        carInterest: sanitized.carInterest,
        budget: sanitized.budget,
        status: sanitized.status,
        lostReason: sanitized.lostReason,
        notes: sanitized.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setName('');
      setPhone('');
      setSource('whatsapp');
      setCarInterest('');
      setBudget('');
      setStatus('new');
      setLostReason('');
      setNotes('');
      setSuccessMsg(`Lead "${sanitized.name}" added.`);
    } catch (err) {
      reportFirestoreFailure(
        err,
        OperationType.CREATE,
        'leads',
        'Could not save lead to Firestore. Please check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isFirebaseAdmin = firebaseUser?.email === 'mahadbinsaid1@gmail.com';

  async function handleStatusChange(
    lead: LeadRecord,
    nextStatus: LeadStatus,
    lostReasonInput?: string
  ) {
    if (!firebaseUser) return;
    setError(null);

    const effectiveLostReason =
      nextStatus === 'lost' ? (lostReasonInput ?? lead.lostReason).trim() : '';

    const check = validateStageTransition({
      currentStatus: lead.status,
      nextStatus,
      lostReason: effectiveLostReason,
      isAdmin: isFirebaseAdmin,
    });

    if (!check.allowed) {
      setError(check.reason ?? 'Stage transition not allowed.');
      return;
    }

    const path = `leads/${lead.id}`;
    try {
      await updateDoc(doc(db, 'leads', lead.id), {
        status: nextStatus,
        lostReason: effectiveLostReason,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      reportFirestoreFailure(
        err,
        OperationType.UPDATE,
        path,
        'Could not update lead status in Firestore.'
      );
    }
  }

  async function handleDeleteLead(lead: LeadRecord) {
    if (!firebaseUser) return;
    setError(null);
    const path = `leads/${lead.id}`;
    try {
      await deleteDoc(doc(db, 'leads', lead.id));
    } catch (err) {
      reportFirestoreFailure(
        err,
        OperationType.DELETE,
        path,
        'Could not delete lead from Firestore.'
      );
    }
  }

  const sourceAndSearchLeads = filterLeads(leads, {
    search,
    sourceFilter,
    statusFilter: 'all',
  });

  const filteredLeads = filterLeads(leads, {
    search,
    sourceFilter,
    statusFilter,
  });

  const statusCounts = countLeadsByStatus(sourceAndSearchLeads);
  const hasActiveFilters =
    search.trim().length > 0 || sourceFilter !== 'all' || statusFilter !== 'all';

  function resetFilters() {
    setSearch('');
    setSourceFilter('all');
    setStatusFilter('all');
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t.leadsTitle}</h1>
          <p className="text-sm text-slate-600">
            Capture buyer inquiries from WhatsApp, PakWheels, OLX, and social ads for {tenant.name}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowForm((prev) => !prev);
            setError(null);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{showForm ? 'Hide Lead Form' : t.addLead}</span>
        </button>
      </div>

      {/* Google Auth Bar for Cloud Sync */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {firebaseUser ? (
          <>
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {firebaseUser.displayName ?? 'Dealership Account'}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {firebaseUser.email} · {leads.length} synced leads
              </p>
            </div>
            <button
              type="button"
              onClick={handleGoogleSignOut}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Disconnect Google</span>
            </button>
          </>
        ) : (
          <>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-slate-900">
                Sign in with Google to sync dealership leads
              </p>
              <p className="text-xs text-slate-500">
                Your leads are securely scoped to your verified Google account.
              </p>
            </div>
            <button
              type="button"
              disabled={!authReady || authLoading}
              onClick={handleGoogleSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>{authLoading ? 'Connecting...' : 'Sign in with Google'}</span>
            </button>
          </>
        )}
      </div>

      {successMsg && (
        <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {successMsg}
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {/* Add Lead Form */}
      {showForm && (
        <form onSubmit={handleAddLead} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Add New Car Buyer Lead</h2>
            <span className="text-xs text-slate-500">All fields validated before save</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="lead-name" className="block text-sm font-medium text-slate-700">
                Buyer Name
              </label>
              <input
                id="lead-name"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Faisal Mehmood"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lead-phone" className="block text-sm font-medium text-slate-700">
                Phone Number
              </label>
              <input
                id="lead-phone"
                name="phone"
                type="tel"
                required
                minLength={7}
                maxLength={25}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0300-1234567"
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lead-source" className="block text-sm font-medium text-slate-700">
                Lead Source
              </label>
              <select
                id="lead-source"
                name="source"
                value={source}
                onChange={(e) => setSource(e.target.value as LeadSource)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {LEAD_SOURCES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lead-car-interest" className="block text-sm font-medium text-slate-700">
                Car Interest
              </label>
              <input
                id="lead-car-interest"
                name="carInterest"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={carInterest}
                onChange={(e) => setCarInterest(e.target.value)}
                placeholder="Toyota Corolla Altis 2020"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lead-budget" className="block text-sm font-medium text-slate-700">
                Budget (PKR)
              </label>
              <input
                id="lead-budget"
                name="budget"
                type="number"
                required
                min={0}
                max={1000000000}
                step={10000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="4800000"
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lead-status" className="block text-sm font-medium text-slate-700">
                Pipeline Status
              </label>
              <select
                id="lead-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {LEAD_STATUSES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {status === 'lost' && (
            <div className="space-y-1.5">
              <label htmlFor="lead-lost-reason" className="block text-sm font-medium text-slate-700">
                Lost Reason (Required)
              </label>
              <input
                id="lead-lost-reason"
                name="lostReason"
                type="text"
                required
                minLength={2}
                maxLength={240}
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                placeholder="Customer budget mismatch or purchased elsewhere"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="lead-notes" className="block text-sm font-medium text-slate-700">
              Notes
            </label>
            <textarea
              id="lead-notes"
              name="notes"
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Prefers Lahore registration, white or silver, wants inspection report before test drive."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Saving Lead...' : 'Save Lead'}
            </button>
          </div>
        </form>
      )}

      {/* Search, Lead Source & Status Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="relative sm:max-w-xs w-full">
              <label htmlFor="lead-search" className="sr-only">
                Search leads by customer name or phone
              </label>
              <Search
                className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="lead-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer name or phone..."
                className="w-full ps-9 pe-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="sm:w-48 w-full">
              <label htmlFor="lead-source-filter" className="sr-only">
                Filter leads by source
              </label>
              <select
                id="lead-source-filter"
                aria-label="Filter leads by source"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | LeadSource)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="all">All Sources</option>
                {LEAD_SOURCES.map((src) => (
                  <option key={src.value} value={src.value}>
                    {src.label}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto shrink-0"
            role="group"
            aria-label="Lead view mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('board')}
              aria-pressed={viewMode === 'board'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                viewMode === 'board'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
            role="group"
            aria-label="Filter leads by status"
          >
            <button
              type="button"
              aria-pressed={statusFilter === 'all'}
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap ${
                statusFilter === 'all'
                  ? 'bg-white text-teal-800 font-semibold shadow-xs'
                  : 'text-slate-600 font-medium hover:text-slate-900'
              }`}
            >
              All ({sourceAndSearchLeads.length})
            </button>
            {LEAD_STATUSES.map((st) => (
              <button
                key={st.value}
                type="button"
                aria-pressed={statusFilter === st.value}
                onClick={() => setStatusFilter(st.value)}
                className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap ${
                  statusFilter === st.value
                    ? 'bg-white text-teal-800 font-semibold shadow-xs'
                    : 'text-slate-600 font-medium hover:text-slate-900'
                }`}
              >
                {st.label}
                {statusCounts[st.value] > 0 ? ` (${statusCounts[st.value]})` : ''}
              </button>
            ))}
          </div>

          {hasActiveFilters && leads.length > 0 && (
            <p className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
              Showing {filteredLeads.length} of {leads.length} leads
            </p>
          )}
        </div>
      </div>

      {/* Kanban Board View or Leads Table */}
      {viewMode === 'board' ? (
        loadingLeads ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {[1, 2, 3, 4, 5].map((idx) => (
              <div key={idx} className="h-72 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : (
          <LeadKanbanBoard
            leads={sourceAndSearchLeads}
            activeStatusFilter={statusFilter}
            isConnected={Boolean(firebaseUser)}
            isAdmin={isFirebaseAdmin}
            onMoveStage={handleStatusChange}
            onDeleteLead={handleDeleteLead}
          />
        )
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loadingLeads ? (
            <div className="p-6 space-y-3">
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
            </div>
          ) : !firebaseUser ? (
            <div className="p-10 text-center space-y-3">
              <CarFront className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">
                Connect your Google account to view and store leads
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Once signed in, every new lead saved above syncs across sessions in real time.
              </p>
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <CarFront className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
              {leads.length > 0 && hasActiveFilters ? (
                <>
                  <p className="text-sm font-medium text-slate-900">
                    No leads match your current search or filters
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
                  >
                    Reset filters
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-slate-900">No leads recorded yet</p>
                  <p className="text-xs text-slate-500">
                    Use the Add New Car Buyer Lead form above to capture your first inquiry.
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Buyer &amp; Source</th>
                    <th className="px-5 py-3">Car Interest</th>
                    <th className="px-5 py-3 text-right">Budget</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Notes</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLeads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{lead.name}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{lead.phone}</span> ·{' '}
                          {getLeadSourceLabel(lead.source)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-800 whitespace-nowrap">
                        {lead.carInterest}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatPkr(lead.budget)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {lead.status === 'sold' && !isFirebaseAdmin ? (
                          <span className="text-xs font-semibold text-emerald-700">
                            {getLeadStatusLabel(lead.status)}
                          </span>
                        ) : (
                          <select
                            aria-label={`Status for ${lead.name}`}
                            value={lead.status}
                            onChange={(e) =>
                              void handleStatusChange(lead, e.target.value as LeadStatus)
                            }
                            className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                          >
                            {LEAD_STATUSES.map((st) => (
                              <option key={st.value} value={st.value}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 max-w-xs truncate">
                        {lead.status === 'lost' && lead.lostReason
                          ? `Lost: ${lead.lostReason}`
                          : lead.notes || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleDeleteLead(lead)}
                          aria-label={`Delete lead ${lead.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
