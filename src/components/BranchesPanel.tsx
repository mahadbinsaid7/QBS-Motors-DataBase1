import { useState, type FormEvent } from 'react';
import { Building2, Lock, Plus, Search } from 'lucide-react';
import { createBranchApi, updateBranchApi } from '../lib/api';
import { PAKISTAN_CITIES, UI_TEXT } from '../lib/i18n';
import { hasPermission } from '../lib/rbac';
import type { Branch, Language, Subscription, UserProfile } from '../lib/types';

interface BranchesPanelProps {
  lang: Language;
  token: string;
  user: UserProfile;
  subscription: Subscription;
  branches: Branch[];
  loading: boolean;
  onBranchCreated: (branch: Branch) => void;
  onBranchUpdated: (branch: Branch) => void;
}

export function BranchesPanel({
  lang,
  token,
  user,
  subscription,
  branches,
  loading,
  onBranchCreated,
  onBranchUpdated,
}: BranchesPanelProps) {
  const t = UI_TEXT[lang];
  const canWrite = hasPermission(user.role, 'branches:write');

  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState<string>('Lahore');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = branches.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      b.city.toLowerCase().includes(q) ||
      b.address.toLowerCase().includes(q)
    );
  });

  async function handleCreateBranch(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await createBranchApi(token, { name, city, address, phone });
      onBranchCreated(created);
      setName('');
      setAddress('');
      setPhone('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create branch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(branch: Branch) {
    setError(null);
    try {
      const updated = await updateBranchApi(token, branch.id, { isActive: !branch.isActive });
      onBranchUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update branch.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t.branchesTitle}</h1>
          <p className="text-sm text-slate-600">
            <span className="font-mono tabular-nums">
              {branches.filter((b) => b.isActive).length} / {subscription.maxBranches}
            </span>{' '}
            active branches used on <span className="capitalize font-medium">{subscription.plan}</span> plan.
          </p>
        </div>

        {canWrite ? (
          <button
            type="button"
            onClick={() => {
              setShowForm((prev) => !prev);
              setError(null);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{showForm ? 'Close Form' : t.addBranch}</span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 text-xs text-slate-500">
            <Lock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>{t.restrictedNote}</span>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {showForm && canWrite && (
        <form onSubmit={handleCreateBranch} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Create New Showroom Branch</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="branch-name" className="block text-sm font-medium text-slate-700">
                Branch Name
              </label>
              <input
                id="branch-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Gulberg III Showroom"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="branch-city" className="block text-sm font-medium text-slate-700">
                City
              </label>
              <select
                id="branch-city"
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
              <label htmlFor="branch-address" className="block text-sm font-medium text-slate-700">
                Showroom Address
              </label>
              <input
                id="branch-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Main Boulevard, Gulberg III"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="branch-phone" className="block text-sm font-medium text-slate-700">
                Phone Number
              </label>
              <input
                id="branch-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="042-35712200"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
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
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Save Branch'}
            </button>
          </div>
        </form>
      )}

      {/* Search bar */}
      <div className="relative max-w-sm">
        <label htmlFor="branch-search" className="sr-only">
          Search branches
        </label>
        <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input
          id="branch-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search branch name or city..."
          className="w-full ps-9 pe-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
        />
      </div>

      {/* Branches Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">No matching branches found</p>
            <p className="text-xs text-slate-500">
              Try clearing your search filter or add a new showroom location.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Showroom Name</th>
                  <th className="px-5 py-3">City</th>
                  <th className="px-5 py-3">Address &amp; Phone</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((branch) => (
                  <tr key={branch.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{branch.name}</p>
                      {branch.isMain && (
                        <p className="text-xs text-teal-700 font-medium">{t.mainBranch}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">{branch.city}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      <p className="truncate max-w-xs">{branch.address || 'Address not set'}</p>
                      {branch.phone && (
                        <p className="text-xs font-mono text-slate-500">{branch.phone}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-xs font-medium ${
                          branch.isActive ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {branch.isActive ? t.activeStatus : t.inactiveStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canWrite && !branch.isMain ? (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(branch)}
                          aria-label={`${branch.isActive ? 'Deactivate' : 'Activate'} ${branch.name}`}
                          className="text-xs font-medium text-slate-700 hover:text-teal-700 px-2.5 py-1.5 border border-slate-200 rounded-md hover:border-teal-300 transition-colors whitespace-nowrap"
                        >
                          {branch.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {branch.isMain ? 'Primary' : 'Read only'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
