import { useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, Lock, ShieldCheck, Users } from 'lucide-react';
import { updateTenantApi } from '../lib/api';
import { PAKISTAN_CITIES, ROLE_LABELS, UI_TEXT } from '../lib/i18n';
import { formatPkr, hasPermission } from '../lib/rbac';
import type { Branch, Language, PipelineStage, Subscription, Tenant, UserProfile } from '../lib/types';
import type { WorkspaceTab } from './WorkspaceShell';

interface OverviewPanelProps {
  lang: Language;
  token: string;
  tenant: Tenant;
  user: UserProfile;
  subscription: Subscription;
  branches: Branch[];
  members: UserProfile[];
  pipelineStages: PipelineStage[];
  onTenantUpdated: (tenant: Tenant) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

export function OverviewPanel({
  lang,
  token,
  tenant,
  user,
  subscription,
  branches,
  members,
  pipelineStages,
  onTenantUpdated,
  onNavigate,
}: OverviewPanelProps) {
  const t = UI_TEXT[lang];
  const canEditTenant = hasPermission(user.role, 'tenant:manage');

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(tenant.name);
  const [city, setCity] = useState(tenant.city);
  const [phone, setPhone] = useState(tenant.phone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const activeBranches = branches.filter((b) => b.isActive).length;
  const activeMembers = members.filter((m) => m.isActive).length;

  async function handleSaveTenant(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      const updated = await updateTenantApi(token, { name, city, phone });
      onTenantUpdated(updated);
      setEditing(false);
      setSavedMsg('Dealership profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update dealership.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t.overviewTitle}</h1>
          <p className="text-sm text-slate-600">
            {tenant.name} · {tenant.city} · <span className="font-mono">{tenant.phone}</span>
          </p>
        </div>
        {canEditTenant ? (
          <button
            type="button"
            onClick={() => {
              setName(tenant.name);
              setCity(tenant.city);
              setPhone(tenant.phone);
              setEditing((prev) => !prev);
            }}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            {editing ? 'Cancel Edit' : 'Edit Dealership Profile'}
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 text-xs text-slate-500">
            <Lock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Workspace settings locked to Owner</span>
          </div>
        )}
      </div>

      {savedMsg && (
        <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{savedMsg}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {editing && canEditTenant && (
        <form onSubmit={handleSaveTenant} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Update Dealership Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tenant-name" className="block text-sm font-medium text-slate-700">
                Dealership Name
              </label>
              <input
                id="tenant-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tenant-city" className="block text-sm font-medium text-slate-700">
                Primary City
              </label>
              <select
                id="tenant-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {PAKISTAN_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tenant-phone" className="block text-sm font-medium text-slate-700">
                Contact Phone
              </label>
              <input
                id="tenant-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Plan</span>
            <span className="capitalize text-emerald-700 font-semibold">{subscription.status}</span>
          </div>
          <p className="text-2xl font-bold text-slate-900 capitalize">{subscription.plan}</p>
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            {formatPkr(subscription.pricePkr)} / month
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Showroom Branches</span>
            <Building2 className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {activeBranches} / {subscription.maxBranches}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('branches')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800"
          >
            Manage branches
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Team Capacity</span>
            <Users className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {hasPermission(user.role, 'team:read_all')
              ? `${activeMembers} / ${subscription.maxAgents}`
              : '1 (Self)'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('team')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800"
          >
            {hasPermission(user.role, 'team:read_all') ? 'View team roster' : 'View your profile'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Your Access Role</span>
            <ShieldCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
          </div>
          <p className="text-xl font-bold text-slate-900">{ROLE_LABELS[lang][user.role]}</p>
          <button
            type="button"
            onClick={() => onNavigate('access')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800"
          >
            Inspect RBAC matrix
          </button>
        </div>
      </div>

      {/* Seeded Pipeline Stages (Ready for Phase 2 & 3) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tenant Sales Pipeline Stages (Provisioned)
            </h2>
            <p className="text-sm text-slate-600">
              Automatically seeded in your tenant database during onboarding for Phase 3 Kanban &amp; Follow-ups.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {pipelineStages.length} stages
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {pipelineStages.map((stage) => (
            <div
              key={stage.id}
              className="p-3 bg-slate-50 rounded-lg space-y-1"
            >
              <p className="text-xs font-mono text-slate-500 tabular-nums">0{stage.position}</p>
              <p className="text-sm font-semibold text-slate-900">{stage.name}</p>
              <p className="text-xs text-slate-500">
                {stage.isWon ? 'Closed Won' : stage.isLost ? 'Reason Req.' : 'Active Stage'}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Phase Roadmap Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Phase 1 Foundation Complete</h2>
            <p className="text-sm text-slate-600">
              Tenant isolation, authentication, role permissions, branches, and full PostgreSQL/Supabase RLS migration are active.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('schema')}
            className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start"
          >
            Inspect SQL Migration
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-sm">
          <div>
            <p className="font-semibold text-slate-900">Next · Phase 2</p>
            <p className="text-slate-600 text-xs mt-1">
              Lead capture forms, Customer buyer/seller directory, and Vehicle inventory with PKR pricing.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">Phase 3 &amp; 4</p>
            <p className="text-slate-600 text-xs mt-1">
              Kanban sales pipeline, overdue follow-up reminders, deals ledger, and agent commission engine.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">Phase 5 to 8</p>
            <p className="text-slate-600 text-xs mt-1">
              Profit &amp; conversion analytics, JazzCash/Easypaisa billing, Roman Urdu AI replies, and SEO calculators.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
