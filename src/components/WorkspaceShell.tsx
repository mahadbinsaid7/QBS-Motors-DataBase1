import { useState, type ReactNode } from 'react';
import {
  Building2,
  ClipboardList,
  Database,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { ROLE_LABELS, UI_TEXT } from '../lib/i18n';
import type { Language, Tenant, UserProfile } from '../lib/types';

export type WorkspaceTab = 'overview' | 'leads' | 'branches' | 'team' | 'access' | 'schema';

interface WorkspaceShellProps {
  lang: Language;
  onToggleLang: () => void;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  tenant: Tenant;
  user: UserProfile;
  onSignOut: () => void;
  children: ReactNode;
}

export function WorkspaceShell({
  lang,
  onToggleLang,
  activeTab,
  onSelectTab,
  tenant,
  user,
  onSignOut,
  children,
}: WorkspaceShellProps) {
  const t = UI_TEXT[lang];
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: t.navOverview, icon: LayoutDashboard },
    { id: 'leads', label: t.navLeads, icon: ClipboardList },
    { id: 'branches', label: t.navBranches, icon: Building2 },
    { id: 'team', label: t.navTeam, icon: Users },
    { id: 'access', label: t.navAccess, icon: ShieldCheck },
    { id: 'schema', label: t.navSchema, icon: Database },
  ];

  const activeNavLabel = navItems.find((item) => item.id === activeTab)?.label ?? t.navOverview;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-e border-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
          {t.brand}
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-4 border-b border-slate-100 space-y-1">
        <p className="text-sm font-semibold text-slate-900 truncate">{tenant.name}</p>
        <p className="text-xs text-slate-500 truncate">
          {tenant.city} · {user.branchName ?? t.mainBranch}
        </p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg whitespace-nowrap ${
                isActive
                  ? 'bg-teal-50 text-teal-900 font-semibold'
                  : 'text-slate-600 font-medium hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-slate-900 truncate">{user.fullName}</p>
          <p className="text-xs text-slate-500 truncate">
            {ROLE_LABELS[lang][user.role]} · {user.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 text-slate-500" aria-hidden="true" />
          <span>{t.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ms-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-medium text-slate-500 truncate hidden sm:inline">
                {tenant.name}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span>{t.switchLangLabel}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
