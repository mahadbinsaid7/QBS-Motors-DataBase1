import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAddAgentWithinPlan,
  canAddBranchWithinPlan,
  canAssignRole,
  canModifyMemberRoleOrStatus,
  formatPkr,
  hasPermission,
  normalizePakistanPhone,
  slugifyDealership,
} from './rbac';

test('RBAC permission matrix enforces strict role boundaries', () => {
  assert.equal(hasPermission('owner', 'tenant:manage'), true);
  assert.equal(hasPermission('owner', 'team:manage_roles'), true);
  assert.equal(hasPermission('owner', 'audit:read'), true);

  assert.equal(hasPermission('manager', 'branches:write'), true);
  assert.equal(hasPermission('manager', 'leads:assign'), true);
  assert.equal(hasPermission('manager', 'billing:manage'), false);
  assert.equal(hasPermission('manager', 'team:manage_roles'), false);

  assert.equal(hasPermission('sales_agent', 'branches:read'), true);
  assert.equal(hasPermission('sales_agent', 'branches:write'), false);
  assert.equal(hasPermission('sales_agent', 'team:read_all'), false);
  assert.equal(hasPermission('sales_agent', 'audit:read'), false);
});

test('canAssignRole allows manager to add sales agents only, owner any role', () => {
  assert.equal(canAssignRole('owner', 'manager'), true);
  assert.equal(canAssignRole('owner', 'owner'), true);
  assert.equal(canAssignRole('manager', 'sales_agent'), true);
  assert.equal(canAssignRole('manager', 'manager'), false);
  assert.equal(canAssignRole('manager', 'owner'), false);
  assert.equal(canAssignRole('sales_agent', 'sales_agent'), false);
});

test('last active owner protection blocks demoting or deactivating sole owner', () => {
  const blockedDemote = canModifyMemberRoleOrStatus({
    actorRole: 'owner',
    targetUser: { id: 'u1', role: 'owner', isActive: true },
    nextRole: 'manager',
    activeOwnerCount: 1,
  });
  assert.equal(blockedDemote.allowed, false);

  const blockedDeactivate = canModifyMemberRoleOrStatus({
    actorRole: 'owner',
    targetUser: { id: 'u1', role: 'owner', isActive: true },
    nextIsActive: false,
    activeOwnerCount: 1,
  });
  assert.equal(blockedDeactivate.allowed, false);

  const allowedWhenTwoOwners = canModifyMemberRoleOrStatus({
    actorRole: 'owner',
    targetUser: { id: 'u1', role: 'owner', isActive: true },
    nextRole: 'manager',
    activeOwnerCount: 2,
  });
  assert.equal(allowedWhenTwoOwners.allowed, true);
});

test('plan limits enforce agent and branch quotas', () => {
  assert.equal(
    canAddAgentWithinPlan(2, { maxAgents: 2, status: 'trialing' }).allowed,
    false
  );
  assert.equal(
    canAddAgentWithinPlan(1, { maxAgents: 2, status: 'trialing' }).allowed,
    true
  );
  assert.equal(
    canAddBranchWithinPlan(1, { maxBranches: 1, status: 'active' }).allowed,
    false
  );
  assert.equal(
    canAddBranchWithinPlan(1, { maxBranches: 5, status: 'active' }).allowed,
    true
  );
});

test('Pakistani phone normalization and PKR formatting', () => {
  assert.equal(normalizePakistanPhone('03001234567'), '0300-1234567');
  assert.equal(normalizePakistanPhone('+923219876543'), '0321-9876543');
  assert.equal(formatPkr(5999), 'Rs. 5,999');
  assert.equal(slugifyDealership('Lahore Motors Pvt Ltd!'), 'lahore-motors-pvt-ltd');
});
