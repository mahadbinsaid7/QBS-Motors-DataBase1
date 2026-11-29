export type AppRole = 'owner' | 'manager' | 'sales_agent';

export type Language = 'en' | 'ur';

export type SubscriptionPlan = 'starter' | 'professional' | 'business';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled' | 'suspended';

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  city: string;
  phone: string;
  defaultLanguage: Language;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  tenantId: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  isMain: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  tenantId: string;
  branchId: string | null;
  branchName?: string | null;
  role: AppRole;
  fullName: string;
  email: string;
  phone: string;
  preferredLanguage: Language;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Subscription {
  id: string;
  tenantId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  pricePkr: number;
  maxAgents: number;
  maxBranches: number;
  aiEnabled: boolean;
  paymentMethod: string;
  trialEndsAt: string;
  currentPeriodEnd: string;
}

export interface PipelineStage {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  position: number;
  isWon: boolean;
  isLost: boolean;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: AppRole | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DemoAccountSummary {
  id: string;
  tenantName: string;
  city: string;
  fullName: string;
  email: string;
  role: AppRole;
  branchName: string;
}

export interface AuthSession {
  token: string;
  user: UserProfile;
  tenant: Tenant;
  subscription: Subscription;
}
