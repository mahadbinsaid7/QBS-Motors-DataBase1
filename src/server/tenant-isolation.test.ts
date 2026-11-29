import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db';
import {
  createBranchForTenant,
  hashPassword,
  inviteMemberForTenant,
  listAuditLogsForUser,
  listBranchesForTenant,
  listTeamForUser,
  loginWithPassword,
  ServiceError,
  signToken,
  signupDealership,
  updateBranchForTenant,
  updateMemberForTenant,
  verifyPassword,
  verifyToken,
} from './auth';

test('password hashing and HMAC Bearer token signing verify accurately', () => {
  const hash = hashPassword('PakMotors@2026');
  assert.equal(verifyPassword('PakMotors@2026', hash), true);
  assert.equal(verifyPassword('wrong-pass', hash), false);

  const token = signToken({ userId: 'u-1', tenantId: 't-1', role: 'owner' });
  const payload = verifyToken(token);
  assert.ok(payload);
  assert.equal(payload.userId, 'u-1');
  assert.equal(payload.tenantId, 't-1');
  assert.equal(payload.role, 'owner');

  // Tampered token fails verification
  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyToken(tampered), null);
});

test('signupDealership atomically provisions tenant, main branch, owner, trial plan, and pipeline stages', () => {
  const db = createDatabase(':memory:');
  const result = signupDealership(db, {
    dealershipName: 'Karachi Auto Mart',
    city: 'Karachi',
    phone: '03009998877',
    fullName: 'Tariq Mahmood',
    email: 'tariq@karachiautomart.pk',
    password: 'StrongPassword123!',
    preferredLanguage: 'en',
  });

  assert.equal(result.tenant.name, 'Karachi Auto Mart');
  assert.equal(result.tenant.phone, '0300-9998877');
  assert.equal(result.user.role, 'owner');
  assert.equal(result.subscription.plan, 'starter');
  assert.equal(result.subscription.status, 'trialing');
  assert.equal(result.pipelineStages.length, 7);

  // Login works with newly created credentials
  const loggedIn = loginWithPassword(db, {
    email: 'tariq@karachiautomart.pk',
    password: 'StrongPassword123!',
  });
  assert.equal(loggedIn.tenant.id, result.tenant.id);
});

test('multi-tenant isolation blocks cross-tenant reads and mutations', () => {
  const db = createDatabase(':memory:');
  const t1Owner = {
    userId: '11111111-0001-4111-8111-111111111111',
    tenantId: '11111111-1111-4111-8111-111111111111',
    role: 'owner' as const,
  };
  const t2Owner = {
    userId: '22222222-0001-4222-8222-222222222222',
    tenantId: '22222222-2222-4222-8222-222222222222',
    role: 'owner' as const,
  };

  const t1Branches = listBranchesForTenant(db, t1Owner);
  const t2Branches = listBranchesForTenant(db, t2Owner);
  assert.equal(t1Branches.length, 2);
  assert.equal(t2Branches.length, 1);

  // Tenant 2 Owner CANNOT update Tenant 1 Branch
  assert.throws(
    () => updateBranchForTenant(db, t2Owner, t1Branches[0].id, { name: 'Hijacked Branch' }),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 404
  );

  // Tenant 2 Owner CANNOT invite a member into Tenant 1's branch
  assert.throws(
    () =>
      inviteMemberForTenant(db, t2Owner, {
        fullName: 'Intruder',
        email: 'intruder@isbautohub.pk',
        phone: '03001112233',
        role: 'sales_agent',
        branchId: t1Branches[0].id,
        password: 'Password123!',
      }),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 400
  );

  // Tenant 2 Owner CANNOT update Tenant 1's user
  assert.throws(
    () => updateMemberForTenant(db, t2Owner, '11111111-0003-4111-8111-111111111111', { role: 'owner' }),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 404
  );
});

test('RBAC restricts sales agents from branches write, team roster, and audit logs', () => {
  const db = createDatabase(':memory:');
  const t1Agent = {
    userId: '11111111-0003-4111-8111-111111111111',
    tenantId: '11111111-1111-4111-8111-111111111111',
    role: 'sales_agent' as const,
  };
  const t1Owner = {
    userId: '11111111-0001-4111-8111-111111111111',
    tenantId: '11111111-1111-4111-8111-111111111111',
    role: 'owner' as const,
  };

  // Sales Agent only sees self in team listing
  const agentTeamView = listTeamForUser(db, t1Agent);
  assert.equal(agentTeamView.length, 1);
  assert.equal(agentTeamView[0].id, t1Agent.userId);

  // Owner sees all 3 members
  const ownerTeamView = listTeamForUser(db, t1Owner);
  assert.equal(ownerTeamView.length, 3);

  // Sales Agent cannot create branches or read audit logs
  assert.throws(
    () => createBranchForTenant(db, t1Agent, { name: 'Unauthorized', city: 'Lahore' }),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 403
  );
  assert.throws(
    () => listAuditLogsForUser(db, t1Agent),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 403
  );

  // Owner cannot demote sole owner
  assert.throws(
    () => updateMemberForTenant(db, t1Owner, t1Owner.userId, { role: 'manager' }),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 403
  );
});
