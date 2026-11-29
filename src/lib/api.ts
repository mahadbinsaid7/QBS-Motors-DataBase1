import type {
  AuditLogEntry,
  AuthSession,
  Branch,
  DemoAccountSummary,
  Language,
  PipelineStage,
  Subscription,
  Tenant,
  UserProfile,
} from './types';

export interface SessionBundleResponse extends AuthSession {
  pipelineStages: PipelineStage[];
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...rest,
    headers: mergedHeaders,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchDemoAccounts(): Promise<DemoAccountSummary[]> {
  const data = await requestJson<{ accounts: DemoAccountSummary[] }>('/api/demo-accounts');
  return data.accounts;
}

export async function signupDealershipApi(payload: {
  dealershipName: string;
  city: string;
  phone: string;
  fullName: string;
  email: string;
  password: string;
  preferredLanguage: Language;
}): Promise<SessionBundleResponse> {
  return requestJson<SessionBundleResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginApi(payload: {
  email: string;
  password: string;
}): Promise<SessionBundleResponse> {
  return requestJson<SessionBundleResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function demoLoginApi(email: string): Promise<SessionBundleResponse> {
  return requestJson<SessionBundleResponse>('/api/auth/demo-login', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function updateTenantApi(
  token: string,
  payload: { name?: string; city?: string; phone?: string; defaultLanguage?: Language }
): Promise<Tenant> {
  const data = await requestJson<{ tenant: Tenant }>('/api/tenant', {
    method: 'PATCH',
    token,
    body: JSON.stringify(payload),
  });
  return data.tenant;
}

export async function fetchBranchesApi(token: string): Promise<Branch[]> {
  const data = await requestJson<{ branches: Branch[] }>('/api/branches', { token });
  return data.branches;
}

export async function createBranchApi(
  token: string,
  payload: { name: string; city: string; address: string; phone: string }
): Promise<Branch> {
  const data = await requestJson<{ branch: Branch }>('/api/branches', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
  return data.branch;
}

export async function updateBranchApi(
  token: string,
  branchId: string,
  payload: { name?: string; city?: string; address?: string; phone?: string; isActive?: boolean }
): Promise<Branch> {
  const data = await requestJson<{ branch: Branch }>(`/api/branches/${encodeURIComponent(branchId)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(payload),
  });
  return data.branch;
}

export async function fetchTeamApi(token: string): Promise<UserProfile[]> {
  const data = await requestJson<{ members: UserProfile[] }>('/api/team', { token });
  return data.members;
}

export async function inviteMemberApi(
  token: string,
  payload: {
    fullName: string;
    email: string;
    phone: string;
    role: UserProfile['role'];
    branchId: string;
    password: string;
  }
): Promise<UserProfile> {
  const data = await requestJson<{ member: UserProfile }>('/api/team', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
  return data.member;
}

export async function updateMemberApi(
  token: string,
  memberId: string,
  payload: { role?: UserProfile['role']; branchId?: string; isActive?: boolean }
): Promise<UserProfile> {
  const data = await requestJson<{ member: UserProfile }>(`/api/team/${encodeURIComponent(memberId)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(payload),
  });
  return data.member;
}

export async function fetchAuditLogsApi(token: string): Promise<AuditLogEntry[]> {
  const data = await requestJson<{ logs: AuditLogEntry[] }>('/api/audit-logs', { token });
  return data.logs;
}

export async function fetchSchemaSqlApi(token: string): Promise<{ filename: string; sql: string }> {
  return requestJson<{ filename: string; sql: string }>('/api/schema-sql', { token });
}

export type WorkspaceSubscription = Subscription;
