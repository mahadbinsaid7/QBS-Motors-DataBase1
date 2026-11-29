import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  fetchAuditLogsApi,
  fetchBranchesApi,
  fetchTeamApi,
  type SessionBundleResponse,
} from './lib/api';
import { auth } from './lib/firebase';
import { hasPermission } from './lib/rbac';
import type { AuditLogEntry, Branch, Language, Tenant, UserProfile } from './lib/types';
import { AuditAccessPanel } from './components/AuditAccessPanel';
import { AuthView } from './components/AuthView';
import { BranchesPanel } from './components/BranchesPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LeadManagementPanel } from './components/LeadManagementPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { SchemaExplorerPanel } from './components/SchemaExplorerPanel';
import { TeamPanel } from './components/TeamPanel';
import { WorkspaceShell, type WorkspaceTab } from './components/WorkspaceShell';

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  // Session Bearer token kept strictly in React memory (never localStorage/sessionStorage).
  const [session, setSession] = useState<SessionBundleResponse | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const loadWorkspaceData = useCallback(async (currentSession: SessionBundleResponse) => {
    setLoadingWorkspace(true);
    setAuditError(null);
    try {
      const [branchList, teamList] = await Promise.all([
        fetchBranchesApi(currentSession.token),
        fetchTeamApi(currentSession.token),
      ]);
      setBranches(branchList);
      setMembers(teamList);

      if (hasPermission(currentSession.user.role, 'audit:read')) {
        const logs = await fetchAuditLogsApi(currentSession.token);
        setAuditLogs(logs);
      } else {
        setAuditLogs([]);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  function handleAuthenticated(nextSession: SessionBundleResponse) {
    setSession(nextSession);
    setActiveTab('leads');
    void loadWorkspaceData(nextSession);
  }

  function handleSignOut() {
    setSession(null);
    setBranches([]);
    setMembers([]);
    setAuditLogs([]);
    setActiveTab('overview');
  }

  function handleToggleLang() {
    setLang((prev) => (prev === 'en' ? 'ur' : 'en'));
  }

  function handleTenantUpdated(updatedTenant: Tenant) {
    setSession((prev) => (prev ? { ...prev, tenant: updatedTenant } : prev));
  }

  if (!session) {
    return (
      <AuthView
        lang={lang}
        onToggleLang={handleToggleLang}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <WorkspaceShell
      lang={lang}
      onToggleLang={handleToggleLang}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      tenant={session.tenant}
      user={session.user}
      onSignOut={handleSignOut}
    >
      <ErrorBoundary>
        {activeTab === 'overview' && (
          <OverviewPanel
            lang={lang}
            token={session.token}
            tenant={session.tenant}
            user={session.user}
            subscription={session.subscription}
            branches={branches}
            members={members}
            pipelineStages={session.pipelineStages}
            onTenantUpdated={handleTenantUpdated}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'leads' && (
          <LeadManagementPanel
            lang={lang}
            tenant={session.tenant}
            firebaseUser={firebaseUser}
            authReady={authReady}
          />
        )}

        {activeTab === 'branches' && (
          <BranchesPanel
            lang={lang}
            token={session.token}
            user={session.user}
            subscription={session.subscription}
            branches={branches}
            loading={loadingWorkspace}
            onBranchCreated={(branch) => {
              setBranches((prev) => [...prev, branch]);
              void loadWorkspaceData(session);
            }}
            onBranchUpdated={(updated) => {
              setBranches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
              void loadWorkspaceData(session);
            }}
          />
        )}

        {activeTab === 'team' && (
          <TeamPanel
            lang={lang}
            token={session.token}
            user={session.user}
            subscription={session.subscription}
            branches={branches}
            members={members}
            loading={loadingWorkspace}
            onMemberInvited={(member) => {
              setMembers((prev) => [...prev, member]);
              void loadWorkspaceData(session);
            }}
            onMemberUpdated={(updated) => {
              setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
              void loadWorkspaceData(session);
            }}
          />
        )}

        {activeTab === 'access' && (
          <AuditAccessPanel
            lang={lang}
            user={session.user}
            logs={auditLogs}
            loading={loadingWorkspace}
            error={auditError}
          />
        )}

        {activeTab === 'schema' && (
          <SchemaExplorerPanel lang={lang} token={session.token} />
        )}
      </ErrorBoundary>
    </WorkspaceShell>
  );
}
