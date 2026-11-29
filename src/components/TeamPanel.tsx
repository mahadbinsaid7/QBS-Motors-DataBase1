import { useState, type FormEvent } from 'react';
import { Lock, UserPlus, Users } from 'lucide-react';
import { inviteMemberApi, updateMemberApi } from '../lib/api';
import { ROLE_LABELS, UI_TEXT } from '../lib/i18n';
import { hasPermission } from '../lib/rbac';
import type { AppRole, Branch, Language, Subscription, UserProfile } from '../lib/types';

interface TeamPanelProps {
  lang: Language;
  token: string;
  user: UserProfile;
  subscription: Subscription;
  branches: Branch[];
  members: UserProfile[];
  loading: boolean;
  onMemberInvited: (member: UserProfile) => void;
  onMemberUpdated: (member: UserProfile) => void;
}

export function TeamPanel({
  lang,
  token,
  user,
  subscription,
  branches,
  members,
  loading,
  onMemberInvited,
  onMemberUpdated,
}: TeamPanelProps) {
  const t = UI_TEXT[lang];
  const canInvite = hasPermission(user.role, 'team:invite');
  const canManageRoles = hasPermission(user.role, 'team:manage_roles');

  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all');
  const [showForm, setShowForm] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<AppRole>('sales_agent');
  const [branchId, setBranchId] = useState<string>(branches[0]?.id ?? '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredMembers = members.filter((m) => (roleFilter === 'all' ? true : m.role === roleFilter));

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const targetBranchId = branchId || branches[0]?.id || '';
      const created = await inviteMemberApi(token, {
        fullName,
        email,
        phone,
        role,
        branchId: targetBranchId,
        password,
      });
      onMemberInvited(created);
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add team member.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(member: UserProfile, nextRole: AppRole) {
    setError(null);
    try {
      const updated = await updateMemberApi(token, member.id, { role: nextRole });
      onMemberUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  }

  async function handleToggleActive(member: UserProfile) {
    setError(null);
    try {
      const updated = await updateMemberApi(token, member.id, { isActive: !member.isActive });
      onMemberUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t.teamTitle}</h1>
          <p className="text-sm text-slate-600">
            {hasPermission(user.role, 'team:read_all') ? (
              <>
                <span className="font-mono tabular-nums">
                  {members.filter((m) => m.isActive).length} / {subscription.maxAgents}
                </span>{' '}
                active team seats used on <span className="capitalize font-medium">{subscription.plan}</span> plan.
              </>
            ) : (
              'Sales Agent scope: you can view only your own account profile and assigned branch.'
            )}
          </p>
        </div>

        {canInvite ? (
          <button
            type="button"
            onClick={() => {
              if (!branchId && branches[0]) setBranchId(branches[0].id);
              setShowForm((prev) => !prev);
              setError(null);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{showForm ? 'Close Form' : t.inviteMember}</span>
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

      {showForm && canInvite && (
        <form onSubmit={handleInvite} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Add Dealership Team Member</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="member-name" className="block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="member-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Usman Raza"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="member-email" className="block text-sm font-medium text-slate-700">
                Email Address
              </label>
              <input
                id="member-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usman@dealership.pk"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="member-phone" className="block text-sm font-medium text-slate-700">
                Mobile Number
              </label>
              <input
                id="member-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0301-7766554"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="member-role" className="block text-sm font-medium text-slate-700">
                Role
              </label>
              <select
                id="member-role"
                value={role}
                onChange={(e) => setRole(e.target.value as AppRole)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="sales_agent">{ROLE_LABELS[lang].sales_agent}</option>
                {user.role === 'owner' && (
                  <>
                    <option value="manager">{ROLE_LABELS[lang].manager}</option>
                    <option value="owner">{ROLE_LABELS[lang].owner}</option>
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="member-branch" className="block text-sm font-medium text-slate-700">
                Assigned Branch
              </label>
              <select
                id="member-branch"
                value={branchId || branches[0]?.id || ''}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="member-password" className="block text-sm font-medium text-slate-700">
                Initial Password
              </label>
              <input
                id="member-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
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
              {submitting ? 'Adding...' : 'Create Member Account'}
            </button>
          </div>
        </form>
      )}

      {/* Role Filter Segmented Control */}
      {hasPermission(user.role, 'team:read_all') && (
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Filter team by role">
          {(['all', 'owner', 'manager', 'sales_agent'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                roleFilter === r
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {r === 'all' ? 'All Members' : ROLE_LABELS[lang][r]}
            </button>
          ))}
        </div>
      )}

      {/* Team Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">No members in this role filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Branch</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-medium text-slate-900">
                        {m.fullName} {m.id === user.id ? '(You)' : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        {m.email} · <span className="font-mono">{m.phone}</span>
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap">{m.branchName ?? 'Unassigned'}</td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {canManageRoles ? (
                        <select
                          aria-label={`Role for ${m.fullName}`}
                          value={m.role}
                          onChange={(e) => handleRoleChange(m, e.target.value as AppRole)}
                          className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="owner">{ROLE_LABELS[lang].owner}</option>
                          <option value="manager">{ROLE_LABELS[lang].manager}</option>
                          <option value="sales_agent">{ROLE_LABELS[lang].sales_agent}</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-slate-700">
                          {ROLE_LABELS[lang][m.role]}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`text-xs font-medium ${m.isActive ? 'text-emerald-700' : 'text-red-600'}`}>
                        {m.isActive ? t.activeStatus : t.inactiveStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {canManageRoles ? (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(m)}
                          aria-label={`${m.isActive ? 'Deactivate' : 'Activate'} ${m.fullName}`}
                          className="text-xs font-medium text-slate-700 hover:text-teal-700 px-2.5 py-1.5 border border-slate-200 rounded-md hover:border-teal-300 transition-colors whitespace-nowrap"
                        >
                          {m.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Owner only</span>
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
