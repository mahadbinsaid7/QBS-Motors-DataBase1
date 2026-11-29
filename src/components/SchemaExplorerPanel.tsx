import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { fetchSchemaSqlApi } from '../lib/api';
import { UI_TEXT } from '../lib/i18n';
import type { Language } from '../lib/types';

interface SchemaExplorerPanelProps {
  lang: Language;
  token: string;
}

const NORMALIZED_TABLES = [
  { name: 'tenants', scope: 'Root tenant entity', phase: 'Phase 1' },
  { name: 'branches', scope: 'Showrooms per dealership', phase: 'Phase 1' },
  { name: 'roles & profiles', scope: 'Supabase auth.users RBAC link', phase: 'Phase 1' },
  { name: 'subscriptions', scope: 'Plan limits (Starter/Pro/Business)', phase: 'Phase 1 & 6' },
  { name: 'pipeline_stages', scope: '7-stage car sales workflow', phase: 'Phase 1 & 3' },
  { name: 'customers & vehicles', scope: 'Buyers/sellers & car inventory', phase: 'Phase 2' },
  { name: 'leads & lead_vehicle_interests', scope: 'Inquiries & matched cars', phase: 'Phase 2' },
  { name: 'activities & follow_ups', scope: 'Notes & reminder tasks', phase: 'Phase 3' },
  { name: 'deals, commission_rules & commissions', scope: 'Profit & agent payout engine', phase: 'Phase 4' },
  { name: 'ai_usage_logs & audit_logs', scope: 'AI token limits & security trail', phase: 'Phase 1 & 7' },
];

export function SchemaExplorerPanel({ lang, token }: SchemaExplorerPanelProps) {
  const t = UI_TEXT[lang];
  const [sql, setSql] = useState<string>('');
  const [filename, setFilename] = useState<string>('001_initial_schema.sql');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetchSchemaSqlApi(token)
      .then((res) => {
        if (active) {
          setSql(res.sql);
          setFilename(res.filename);
        }
      })
      .catch(() => {
        if (active) setSql('-- Could not load migration file.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleCopy() {
    if (!sql) return;
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t.schemaTitle}</h1>
          <p className="text-sm text-slate-600">
            Normalized PostgreSQL schema with <code className="font-mono">tenant_id</code> foreign keys, indexes, and Supabase RLS policies.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          disabled={loading || !sql}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-60"
        >
          {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
          <span>{copied ? 'Copied SQL' : 'Copy Migration SQL'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        {NORMALIZED_TABLES.map((tbl) => (
          <div key={tbl.name} className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1">
            <p className="font-mono text-xs font-semibold text-teal-800 truncate">{tbl.name}</p>
            <p className="text-xs text-slate-600">{tbl.scope}</p>
            <p className="text-[11px] font-mono text-slate-400">{tbl.phase}</p>
          </div>
        ))}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300 font-mono">
          <span>supabase/migrations/{filename}</span>
          <span>PostgreSQL 15+ · RLS Enabled</span>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-slate-400 font-mono">Loading SQL migration...</div>
        ) : (
          <pre className="p-5 text-xs font-mono text-slate-200 overflow-x-auto max-h-[540px] leading-relaxed">
            {sql}
          </pre>
        )}
      </div>
    </div>
  );
}
