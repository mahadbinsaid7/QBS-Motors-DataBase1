import { Check, Lock, Minus } from 'lucide-react';
import { UI_TEXT } from '../lib/i18n';
import { hasPermission } from '../lib/rbac';
import type { AuditLogEntry, Language, UserProfile } from '../lib/types';

interface AuditAccessPanelProps {
  lang: Language;
  user: UserProfile;
  logs: AuditLogEntry[];
  loading: boolean;
  error: string | null;
}

const MATRIX_ROWS: Array<{
  capability: string;
  owner: boolean;
  manager: boolean;
  agent: string;
}> = [
  { capability: 'Edit dealership settings & billing', owner: true, manager: false, agent: 'No' },
  { capability: 'Manage showroom branches', owner: true, manager: true, agent: 'Read only' },
  { capability: 'Invite sales agents', owner: true, manager: true, agent: 'No' },
  { capability: 'Assign Owner/Manager roles & deactivate', owner: true, manager: false, agent: 'No' },
  { capability: 'View all dealership leads & assign agents', owner: true, manager: true, agent: 'Assigned only' },
  { capability: 'Approve agent commissions', owner: true, manager: true, agent: 'Own only' },
  { capability: 'Read security audit logs', owner: true, manager: true, agent: 'Blocked (403)' },
];

export function AuditAccessPanel({ lang, user, logs, loading, error }: AuditAccessPanelProps) {
  const t = UI_TEXT[lang];
  const canReadAudit = hasPermission(user.role, 'audit:read');

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5 space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">{t.accessTitle}</h1>
        <p className="text-sm text-slate-600">
          Server-enforced permissions and PostgreSQL RLS policies ensure zero cross-tenant leaks.
        </p>
      </div>

      {/* RBAC Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Role Permission Matrix</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Capability</th>
                <th className="px-5 py-3">Owner / Admin</th>
                <th className="px-5 py-3">Manager</th>
                <th className="px-5 py-3">Sales Agent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MATRIX_ROWS.map((row) => (
                <tr key={row.capability} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-medium text-slate-900">{row.capability}</td>
                  <td className="px-5 py-3">
                    {row.owner ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Allowed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                        <Minus className="w-4 h-4" aria-hidden="true" />
                        No
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {row.manager ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Allowed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                        <Minus className="w-4 h-4" aria-hidden="true" />
                        No
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">{row.agent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tenant Audit Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Tenant Security Audit Log</h2>
          <span className="text-xs font-mono text-slate-500">Scoped by tenant_id</span>
        </div>

        {!canReadAudit ? (
          <div className="p-8 text-center space-y-2">
            <Lock className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">Access Restricted by RBAC</p>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Sales Agents cannot view dealership-wide audit logs. The server enforces{' '}
              <code className="font-mono">403 Forbidden</code> on{' '}
              <code className="font-mono">/api/audit-logs</code>.
            </p>
          </div>
        ) : error ? (
          <div role="alert" className="p-5 text-sm text-red-700 bg-red-50">
            {error}
          </div>
        ) : loading ? (
          <div className="p-6 space-y-3">
            <div className="h-9 bg-slate-100 rounded animate-pulse" />
            <div className="h-9 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 text-xs font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {entry.createdAt}
                    </td>
                    <td className="px-5 py-3 text-slate-900">
                      <span className="font-medium">{entry.actorName ?? 'System'}</span>
                      {entry.actorRole && (
                        <span className="text-xs text-slate-500"> · {entry.actorRole}</span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-teal-800">{entry.action}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 truncate max-w-md">
                      {JSON.stringify(entry.metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
