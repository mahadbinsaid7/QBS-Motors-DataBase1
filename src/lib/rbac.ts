import type { AppRole, Subscription, UserProfile } from './types';

export type Permission =
  | 'tenant:manage'
  | 'billing:manage'
  | 'branches:read'
  | 'branches:write'
  | 'team:read_all'
  | 'team:invite'
  | 'team:manage_roles'
  | 'audit:read'
  | 'leads:read_all'
  | 'leads:assign'
  | 'commissions:approve';

export const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  owner: [
    'tenant:manage',
    'billing:manage',
    'branches:read',
    'branches:write',
    'team:read_all',
    'team:invite',
    'team:manage_roles',
    'audit:read',
    'leads:read_all',
    'leads:assign',
    'commissions:approve',
  ],
  manager: [
    'branches:read',
    'branches:write',
    'team:read_all',
    'team:invite',
    'audit:read',
    'leads:read_all',
    'leads:assign',
    'commissions:approve',
  ],
  sales_agent: [
    'branches:read',
  ],
};

export function hasPermission(role: AppRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function canAssignRole(actorRole: AppRole, targetRole: AppRole): boolean {
  if (actorRole === 'owner') return true;
  if (actorRole === 'manager') return targetRole === 'sales_agent';
  return false;
}

/**
 * Prevents demoting or deactivating the last active owner in a dealership tenant.
 */
export function canModifyMemberRoleOrStatus(params: {
  actorRole: AppRole;
  targetUser: Pick<UserProfile, 'id' | 'role' | 'isActive'>;
  nextRole?: AppRole;
  nextIsActive?: boolean;
  activeOwnerCount: number;
}): { allowed: boolean; reason?: string } {
  if (params.actorRole !== 'owner') {
    return { allowed: false, reason: 'Only dealership owners can update team roles or account status.' };
  }

  const isCurrentlyActiveOwner = params.targetUser.role === 'owner' && params.targetUser.isActive;
  const willStopBeingActiveOwner =
    (params.nextRole !== undefined && params.nextRole !== 'owner') ||
    params.nextIsActive === false;

  if (isCurrentlyActiveOwner && willStopBeingActiveOwner && params.activeOwnerCount <= 1) {
    return {
      allowed: false,
      reason: 'Cannot demote or deactivate the last active owner of a dealership.',
    };
  }

  return { allowed: true };
}

export function canAddAgentWithinPlan(
  activeMemberCount: number,
  subscription: Pick<Subscription, 'maxAgents' | 'status'>
): { allowed: boolean; reason?: string } {
  if (subscription.status === 'suspended' || subscription.status === 'cancelled') {
    return { allowed: false, reason: 'Dealership subscription is inactive.' };
  }
  if (activeMemberCount >= subscription.maxAgents) {
    return {
      allowed: false,
      reason: `Plan limit reached (${activeMemberCount}/${subscription.maxAgents} active team seats).`,
    };
  }
  return { allowed: true };
}

export function canAddBranchWithinPlan(
  activeBranchCount: number,
  subscription: Pick<Subscription, 'maxBranches' | 'status'>
): { allowed: boolean; reason?: string } {
  if (subscription.status === 'suspended' || subscription.status === 'cancelled') {
    return { allowed: false, reason: 'Dealership subscription is inactive.' };
  }
  if (activeBranchCount >= subscription.maxBranches) {
    return {
      allowed: false,
      reason: `Branch limit reached (${activeBranchCount}/${subscription.maxBranches} branches on current plan).`,
    };
  }
  return { allowed: true };
}

/**
 * Normalizes Pakistani mobile numbers into standard 03XX-XXXXXXX format when recognizable.
 */
export function normalizePakistanPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (local.startsWith('92') && local.length === 12) {
    local = `0${local.slice(2)}`;
  } else if (local.startsWith('0092') && local.length === 14) {
    local = `0${local.slice(4)}`;
  }
  if (/^03\d{9}$/.test(local)) {
    return `${local.slice(0, 4)}-${local.slice(4)}`;
  }
  return input.trim();
}

export function formatPkr(amount: number): string {
  return `Rs. ${amount.toLocaleString('en-PK')}`;
}

export function slugifyDealership(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'dealership';
}
