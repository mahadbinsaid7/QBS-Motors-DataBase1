import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  canAddAgentWithinPlan,
  canAddBranchWithinPlan,
  canAssignRole,
  canModifyMemberRoleOrStatus,
  hasPermission,
  normalizePakistanPhone,
  slugifyDealership,
} from '../lib/rbac';
import type {
  AppRole,
  AuditLogEntry,
  Branch,
  DemoAccountSummary,
  Language,
  PipelineStage,
  Subscription,
  Tenant,
  UserProfile,
} from '../lib/types';
import { insertDefaultStages } from './db';

const EPHEMERAL_FALLBACK_SECRET = randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export interface TokenPayload {
  userId: string;
  tenantId: string;
  role: AppRole;
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 12): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.userId || !parsed.tenantId || !parsed.role || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// ZOD VALIDATION SCHEMAS
// ---------------------------------------------------------------------------
export const signupSchema = z.object({
  dealershipName: z.string().trim().min(2, 'Dealership name must be at least 2 characters').max(80),
  city: z.string().trim().min(2, 'City is required').max(50),
  phone: z.string().trim().min(7, 'Valid Pakistani mobile number is required').max(25),
  fullName: z.string().trim().min(2, 'Owner full name is required').max(80),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  preferredLanguage: z.enum(['en', 'ur']).optional().default('en'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const demoLoginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(50).optional(),
  phone: z.string().trim().min(7).max(25).optional(),
  defaultLanguage: z.enum(['en', 'ur']).optional(),
});

export const createBranchSchema = z.object({
  name: z.string().trim().min(2, 'Branch name is required').max(80),
  city: z.string().trim().min(2, 'City is required').max(50),
  address: z.string().trim().max(200).optional().default(''),
  phone: z.string().trim().max(25).optional().default(''),
});

export const updateBranchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(50).optional(),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(25).optional(),
  isActive: z.boolean().optional(),
});

export const inviteMemberSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  phone: z.string().trim().min(7, 'Phone is required').max(25),
  role: z.enum(['owner', 'manager', 'sales_agent']),
  branchId: z.string().min(1, 'Branch assignment is required'),
  password: z.string().min(8, 'Temporary password must be at least 8 characters').max(128),
});

export const updateMemberSchema = z.object({
  role: z.enum(['owner', 'manager', 'sales_agent']).optional(),
  branchId: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// ROW MAPPERS
// ---------------------------------------------------------------------------
function mapTenant(row: Record<string, unknown>): Tenant {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    city: String(row.city),
    phone: String(row.phone),
    defaultLanguage: (row.default_language as Language) ?? 'en',
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapBranch(row: Record<string, unknown>): Branch {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    name: String(row.name),
    city: String(row.city),
    address: String(row.address ?? ''),
    phone: String(row.phone ?? ''),
    isMain: Boolean(row.is_main),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapUser(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    branchId: row.branch_id ? String(row.branch_id) : null,
    branchName: row.branch_name ? String(row.branch_name) : null,
    role: row.role as AppRole,
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone ?? ''),
    preferredLanguage: (row.preferred_language as Language) ?? 'en',
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapSubscription(row: Record<string, unknown>): Subscription {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    plan: row.plan as Subscription['plan'],
    status: row.status as Subscription['status'],
    pricePkr: Number(row.price_pkr),
    maxAgents: Number(row.max_agents),
    maxBranches: Number(row.max_branches),
    aiEnabled: Boolean(row.ai_enabled),
    paymentMethod: String(row.payment_method),
    trialEndsAt: String(row.trial_ends_at),
    currentPeriodEnd: String(row.current_period_end),
  };
}

function mapPipelineStage(row: Record<string, unknown>): PipelineStage {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    name: String(row.name),
    slug: String(row.slug),
    position: Number(row.position),
    isWon: Boolean(row.is_won),
    isLost: Boolean(row.is_lost),
  };
}

function mapAuditLog(row: Record<string, unknown>): AuditLogEntry {
  let parsedMeta: Record<string, unknown> = {};
  try {
    parsedMeta = JSON.parse(String(row.metadata ?? '{}')) as Record<string, unknown>;
  } catch {
    parsedMeta = {};
  }
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    actorId: row.actor_id ? String(row.actor_id) : null,
    actorName: row.actor_name ? String(row.actor_name) : null,
    actorRole: row.actor_role ? (row.actor_role as AppRole) : null,
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: String(row.target_id),
    metadata: parsedMeta,
    createdAt: String(row.created_at),
  };
}

export class ServiceError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: AppRole;
}

export function writeAuditLog(
  db: DatabaseSync,
  params: {
    tenantId: string;
    actorId: string | null;
    actorName: string | null;
    actorRole: AppRole | null;
    action: string;
    targetType: string;
    targetId: string;
    metadata?: Record<string, unknown>;
  }
): void {
  db.prepare(`
    INSERT INTO audit_logs (id, tenant_id, actor_id, actor_name, actor_role, action, target_type, target_id, metadata)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    params.tenantId,
    params.actorId,
    params.actorName,
    params.actorRole,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.metadata ?? {})
  );
}

// ---------------------------------------------------------------------------
// TENANT-SCOPED DOMAIN OPERATIONS
// ---------------------------------------------------------------------------
export function signupDealership(db: DatabaseSync, rawInput: unknown) {
  const input = signupSchema.parse(rawInput);

  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(input.email);
  if (existingEmail) {
    throw new ServiceError(409, 'An account with this email already exists.');
  }

  const tenantId = randomUUID();
  const branchId = randomUUID();
  const userId = randomUUID();
  const subId = randomUUID();
  const normalizedPhone = normalizePakistanPhone(input.phone);

  const baseSlug = slugifyDealership(input.dealershipName);
  const slugConflict = db.prepare('SELECT id FROM tenants WHERE slug = ?').get(baseSlug);
  const uniqueSlug = slugConflict ? `${baseSlug}-${tenantId.slice(0, 4)}` : baseSlug;

  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const passwordHash = hashPassword(input.password);

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO tenants (id, name, slug, city, phone, default_language)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(tenantId, input.dealershipName, uniqueSlug, input.city, normalizedPhone, input.preferredLanguage);

    db.prepare(`
      INSERT INTO branches (id, tenant_id, name, city, address, phone, is_main)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(branchId, tenantId, `${input.city} Main Showroom`, input.city, '', normalizedPhone);

    db.prepare(`
      INSERT INTO users (id, tenant_id, branch_id, role, full_name, email, phone, password_hash, preferred_language, is_active, is_demo)
      VALUES (?, ?, ?, 'owner', ?, ?, ?, ?, ?, 1, 0)
    `).run(userId, tenantId, branchId, input.fullName, input.email, normalizedPhone, passwordHash, input.preferredLanguage);

    // Starter trial plan: 2 agents, 1 branch, 14-day free trial
    db.prepare(`
      INSERT INTO subscriptions (id, tenant_id, plan, status, price_pkr, max_agents, max_branches, ai_enabled, payment_method, trial_ends_at, current_period_end)
      VALUES (?, ?, 'starter', 'trialing', 2999, 2, 1, 0, 'bank_transfer', ?, ?)
    `).run(subId, tenantId, trialEndsAt, trialEndsAt);

    insertDefaultStages(db, tenantId);

    writeAuditLog(db, {
      tenantId,
      actorId: userId,
      actorName: input.fullName,
      actorRole: 'owner',
      action: 'tenant.provisioned',
      targetType: 'tenant',
      targetId: tenantId,
      metadata: { dealershipName: input.dealershipName, city: input.city, plan: 'starter' },
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const token = signToken({ userId, tenantId, role: 'owner' });
  const session = getSessionBundle(db, { userId, tenantId, role: 'owner' });
  return { token, ...session };
}

export function loginWithPassword(db: DatabaseSync, rawInput: unknown) {
  const input = loginSchema.parse(rawInput);

  const userRow = db.prepare(`
    SELECT u.*, b.name AS branch_name
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.email = ?
  `).get(input.email) as Record<string, unknown> | undefined;

  if (!userRow || !verifyPassword(input.password, String(userRow.password_hash))) {
    throw new ServiceError(401, 'Invalid email or password.');
  }

  if (!userRow.is_active) {
    throw new ServiceError(403, 'Your account has been deactivated by your dealership owner.');
  }

  const tenantId = String(userRow.tenant_id);
  const user = mapUser(userRow);
  const tenantRow = db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as Record<string, unknown> | undefined;
  if (!tenantRow || !tenantRow.is_active) {
    throw new ServiceError(403, 'This dealership workspace is currently suspended.');
  }

  writeAuditLog(db, {
    tenantId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'auth.login',
    targetType: 'user',
    targetId: user.id,
    metadata: { method: 'password' },
  });

  const token = signToken({ userId: user.id, tenantId, role: user.role });
  const bundle = getSessionBundle(db, { userId: user.id, tenantId, role: user.role });
  return { token, ...bundle };
}

export function loginWithDemoAccount(db: DatabaseSync, rawInput: unknown) {
  const input = demoLoginSchema.parse(rawInput);

  const userRow = db.prepare(`
    SELECT u.*, b.name AS branch_name
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.email = ? AND u.is_demo = 1 AND u.is_active = 1
  `).get(input.email) as Record<string, unknown> | undefined;

  if (!userRow) {
    throw new ServiceError(404, 'Demo account not found.');
  }

  const user = mapUser(userRow);
  const token = signToken({ userId: user.id, tenantId: user.tenantId, role: user.role });
  const bundle = getSessionBundle(db, { userId: user.id, tenantId: user.tenantId, role: user.role });

  writeAuditLog(db, {
    tenantId: user.tenantId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'auth.demo_login',
    targetType: 'user',
    targetId: user.id,
    metadata: { role: user.role },
  });

  return { token, ...bundle };
}

export function listDemoAccounts(db: DatabaseSync): DemoAccountSummary[] {
  const rows = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.role, t.name AS tenant_name, t.city, COALESCE(b.name, '') AS branch_name
    FROM users u
    JOIN tenants t ON t.id = u.tenant_id
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.is_demo = 1 AND u.is_active = 1
    ORDER BY t.name ASC, CASE u.role WHEN 'owner' THEN 1 WHEN 'manager' THEN 2 ELSE 3 END ASC
  `).all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    tenantName: String(r.tenant_name),
    city: String(r.city),
    fullName: String(r.full_name),
    email: String(r.email),
    role: r.role as AppRole,
    branchName: String(r.branch_name),
  }));
}

export function getSessionBundle(db: DatabaseSync, auth: AuthContext) {
  const userRow = db.prepare(`
    SELECT u.*, b.name AS branch_name
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.id = ? AND u.tenant_id = ?
  `).get(auth.userId, auth.tenantId) as Record<string, unknown> | undefined;

  if (!userRow || !userRow.is_active) {
    throw new ServiceError(401, 'Session user is no longer active.');
  }

  const tenantRow = db.prepare('SELECT * FROM tenants WHERE id = ?').get(auth.tenantId) as Record<string, unknown> | undefined;
  const subRow = db.prepare('SELECT * FROM subscriptions WHERE tenant_id = ?').get(auth.tenantId) as Record<string, unknown> | undefined;
  const stageRows = db.prepare('SELECT * FROM pipeline_stages WHERE tenant_id = ? ORDER BY position ASC').all(auth.tenantId) as Array<Record<string, unknown>>;

  if (!tenantRow || !subRow) {
    throw new ServiceError(404, 'Tenant workspace not found.');
  }

  return {
    user: mapUser(userRow),
    tenant: mapTenant(tenantRow),
    subscription: mapSubscription(subRow),
    pipelineStages: stageRows.map(mapPipelineStage),
  };
}

export function updateTenantForOwner(db: DatabaseSync, auth: AuthContext, rawInput: unknown): Tenant {
  if (!hasPermission(auth.role, 'tenant:manage')) {
    throw new ServiceError(403, 'Only dealership owners can update workspace settings.');
  }

  const input = updateTenantSchema.parse(rawInput);
  const current = db.prepare('SELECT * FROM tenants WHERE id = ?').get(auth.tenantId) as Record<string, unknown> | undefined;
  if (!current) throw new ServiceError(404, 'Tenant not found.');

  const nextName = input.name ?? String(current.name);
  const nextCity = input.city ?? String(current.city);
  const nextPhone = input.phone ? normalizePakistanPhone(input.phone) : String(current.phone);
  const nextLang = input.defaultLanguage ?? String(current.default_language);

  db.prepare(`
    UPDATE tenants
    SET name = ?, city = ?, phone = ?, default_language = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextName, nextCity, nextPhone, nextLang, auth.tenantId);

  const actor = db.prepare('SELECT full_name FROM users WHERE id = ? AND tenant_id = ?').get(auth.userId, auth.tenantId) as { full_name: string } | undefined;
  writeAuditLog(db, {
    tenantId: auth.tenantId,
    actorId: auth.userId,
    actorName: actor?.full_name ?? null,
    actorRole: auth.role,
    action: 'tenant.updated',
    targetType: 'tenant',
    targetId: auth.tenantId,
    metadata: { name: nextName, city: nextCity, defaultLanguage: nextLang },
  });

  const updated = db.prepare('SELECT * FROM tenants WHERE id = ?').get(auth.tenantId) as Record<string, unknown>;
  return mapTenant(updated);
}

export function listBranchesForTenant(db: DatabaseSync, auth: AuthContext): Branch[] {
  const rows = db.prepare(`
    SELECT * FROM branches
    WHERE tenant_id = ?
    ORDER BY is_main DESC, created_at ASC
  `).all(auth.tenantId) as Array<Record<string, unknown>>;
  return rows.map(mapBranch);
}

export function createBranchForTenant(db: DatabaseSync, auth: AuthContext, rawInput: unknown): Branch {
  if (!hasPermission(auth.role, 'branches:write')) {
    throw new ServiceError(403, 'Only owners and managers can create branches.');
  }
  const input = createBranchSchema.parse(rawInput);

  const subRow = db.prepare('SELECT max_branches, status FROM subscriptions WHERE tenant_id = ?').get(auth.tenantId) as
    | { max_branches: number; status: Subscription['status'] }
    | undefined;
  if (!subRow) throw new ServiceError(404, 'Subscription not found.');

  const activeBranches = db.prepare('SELECT COUNT(*) as cnt FROM branches WHERE tenant_id = ? AND is_active = 1').get(auth.tenantId) as { cnt: number };
  const check = canAddBranchWithinPlan(activeBranches.cnt, { maxBranches: subRow.max_branches, status: subRow.status });
  if (!check.allowed) {
    throw new ServiceError(403, check.reason ?? 'Branch limit reached.');
  }

  const branchId = randomUUID();
  const normalizedPhone = input.phone ? normalizePakistanPhone(input.phone) : '';

  db.prepare(`
    INSERT INTO branches (id, tenant_id, name, city, address, phone, is_main, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 0, 1)
  `).run(branchId, auth.tenantId, input.name, input.city, input.address, normalizedPhone);

  const actor = db.prepare('SELECT full_name FROM users WHERE id = ? AND tenant_id = ?').get(auth.userId, auth.tenantId) as { full_name: string } | undefined;
  writeAuditLog(db, {
    tenantId: auth.tenantId,
    actorId: auth.userId,
    actorName: actor?.full_name ?? null,
    actorRole: auth.role,
    action: 'branch.created',
    targetType: 'branch',
    targetId: branchId,
    metadata: { name: input.name, city: input.city },
  });

  const created = db.prepare('SELECT * FROM branches WHERE id = ? AND tenant_id = ?').get(branchId, auth.tenantId) as Record<string, unknown>;
  return mapBranch(created);
}

export function updateBranchForTenant(db: DatabaseSync, auth: AuthContext, branchId: string, rawInput: unknown): Branch {
  if (!hasPermission(auth.role, 'branches:write')) {
    throw new ServiceError(403, 'Only owners and managers can modify branches.');
  }
  const input = updateBranchSchema.parse(rawInput);

  const existing = db.prepare('SELECT * FROM branches WHERE id = ? AND tenant_id = ?').get(branchId, auth.tenantId) as Record<string, unknown> | undefined;
  if (!existing) {
    throw new ServiceError(404, 'Branch not found in your dealership.');
  }

  if (existing.is_main && input.isActive === false) {
    throw new ServiceError(400, 'Main showroom branch cannot be deactivated.');
  }

  const nextName = input.name ?? String(existing.name);
  const nextCity = input.city ?? String(existing.city);
  const nextAddress = input.address ?? String(existing.address);
  const nextPhone = input.phone !== undefined ? normalizePakistanPhone(input.phone) : String(existing.phone);
  const nextActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active);

  db.prepare(`
    UPDATE branches
    SET name = ?, city = ?, address = ?, phone = ?, is_active = ?, updated_at = datetime('now')
    WHERE id = ? AND tenant_id = ?
  `).run(nextName, nextCity, nextAddress, nextPhone, nextActive, branchId, auth.tenantId);

  const actor = db.prepare('SELECT full_name FROM users WHERE id = ? AND tenant_id = ?').get(auth.userId, auth.tenantId) as { full_name: string } | undefined;
  writeAuditLog(db, {
    tenantId: auth.tenantId,
    actorId: auth.userId,
    actorName: actor?.full_name ?? null,
    actorRole: auth.role,
    action: 'branch.updated',
    targetType: 'branch',
    targetId: branchId,
    metadata: { name: nextName, isActive: Boolean(nextActive) },
  });

  const updated = db.prepare('SELECT * FROM branches WHERE id = ? AND tenant_id = ?').get(branchId, auth.tenantId) as Record<string, unknown>;
  return mapBranch(updated);
}

export function listTeamForUser(db: DatabaseSync, auth: AuthContext): UserProfile[] {
  // Owners & managers see all members within their tenant; sales agents see only their own profile (matching RLS).
  if (hasPermission(auth.role, 'team:read_all')) {
    const rows = db.prepare(`
      SELECT u.*, b.name AS branch_name
      FROM users u
      LEFT JOIN branches b ON b.id = u.branch_id
      WHERE u.tenant_id = ?
      ORDER BY CASE u.role WHEN 'owner' THEN 1 WHEN 'manager' THEN 2 ELSE 3 END ASC, u.created_at ASC
    `).all(auth.tenantId) as Array<Record<string, unknown>>;
    return rows.map(mapUser);
  }

  const ownRow = db.prepare(`
    SELECT u.*, b.name AS branch_name
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.id = ? AND u.tenant_id = ?
  `).get(auth.userId, auth.tenantId) as Record<string, unknown> | undefined;
  return ownRow ? [mapUser(ownRow)] : [];
}

export function inviteMemberForTenant(db: DatabaseSync, auth: AuthContext, rawInput: unknown): UserProfile {
  if (!hasPermission(auth.role, 'team:invite')) {
    throw new ServiceError(403, 'Only owners and managers can add team members.');
  }

  const input = inviteMemberSchema.parse(rawInput);

  if (!canAssignRole(auth.role, input.role)) {
    throw new ServiceError(403, 'Managers can only add Sales Agents. Owners can assign any role.');
  }

  // Verify branch belongs to the SAME tenant
  const branch = db.prepare('SELECT id, name FROM branches WHERE id = ? AND tenant_id = ?').get(input.branchId, auth.tenantId) as
    | { id: string; name: string }
    | undefined;
  if (!branch) {
    throw new ServiceError(400, 'Selected branch does not belong to your dealership.');
  }

  const emailTaken = db.prepare('SELECT id FROM users WHERE email = ?').get(input.email);
  if (emailTaken) {
    throw new ServiceError(409, 'A user with this email already exists.');
  }

  const subRow = db.prepare('SELECT max_agents, status FROM subscriptions WHERE tenant_id = ?').get(auth.tenantId) as
    | { max_agents: number; status: Subscription['status'] }
    | undefined;
  if (!subRow) throw new ServiceError(404, 'Subscription not found.');

  const activeMembers = db.prepare('SELECT COUNT(*) as cnt FROM users WHERE tenant_id = ? AND is_active = 1').get(auth.tenantId) as { cnt: number };
  const check = canAddAgentWithinPlan(activeMembers.cnt, { maxAgents: subRow.max_agents, status: subRow.status });
  if (!check.allowed) {
    throw new ServiceError(403, check.reason ?? 'Seat limit reached.');
  }

  const newUserId = randomUUID();
  const normalizedPhone = normalizePakistanPhone(input.phone);
  const passwordHash = hashPassword(input.password);

  db.prepare(`
    INSERT INTO users (id, tenant_id, branch_id, role, full_name, email, phone, password_hash, preferred_language, is_active, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en', 1, 0)
  `).run(newUserId, auth.tenantId, input.branchId, input.role, input.fullName, input.email, normalizedPhone, passwordHash);

  const actor = db.prepare('SELECT full_name FROM users WHERE id = ? AND tenant_id = ?').get(auth.userId, auth.tenantId) as { full_name: string } | undefined;
  writeAuditLog(db, {
    tenantId: auth.tenantId,
    actorId: auth.userId,
    actorName: actor?.full_name ?? null,
    actorRole: auth.role,
    action: 'team.member_added',
    targetType: 'user',
    targetId: newUserId,
    metadata: { fullName: input.fullName, role: input.role, branchName: branch.name },
  });

  const created = db.prepare(`
    SELECT u.*, b.name AS branch_name
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.id = ? AND u.tenant_id = ?
  `).get(newUserId, auth.tenantId) as Record<string, unknown>;

  return mapUser(created);
}

export function updateMemberForTenant(db: DatabaseSync, auth: AuthContext, targetUserId: string, rawInput: unknown): UserProfile {
  const input = updateMemberSchema.parse(rawInput);

  const targetRow = db.prepare('SELECT * FROM users WHERE id = ? AND tenant_id = ?').get(targetUserId, auth.tenantId) as
    | Record<string, unknown>
    | undefined;
  if (!targetRow) {
    throw new ServiceError(404, 'Team member not found in your dealership.');
  }

  const activeOwners = db.prepare(`
    SELECT COUNT(*) as cnt FROM users WHERE tenant_id = ? AND role = 'owner' AND is_active = 1
  `).get(auth.tenantId) as { cnt: number };

  const guard = canModifyMemberRoleOrStatus({
    actorRole: auth.role,
    targetUser: {
      id: String(targetRow.id),
      role: targetRow.role as AppRole,
      isActive: Boolean(targetRow.is_active),
    },
    nextRole: input.role,
    nextIsActive: input.isActive,
    activeOwnerCount: activeOwners.cnt,
  });

  if (!guard.allowed) {
    throw new ServiceError(403, guard.reason ?? 'Permission denied.');
  }

  if (input.branchId) {
    const branch = db.prepare('SELECT id FROM branches WHERE id = ? AND tenant_id = ?').get(input.branchId, auth.tenantId);
    if (!branch) {
      throw new ServiceError(400, 'Branch does not belong to your dealership.');
    }
  }

  const nextRole = input.role ?? (targetRow.role as AppRole);
  const nextBranchId = input.branchId ?? (targetRow.branch_id ? String(targetRow.branch_id) : null);
  const nextActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(targetRow.is_active);

  db.prepare(`
    UPDATE users
    SET role = ?, branch_id = ?, is_active = ?, updated_at = datetime('now')
    WHERE id = ? AND tenant_id = ?
  `).run(nextRole, nextBranchId, nextActive, targetUserId, auth.tenantId);

  const actor = db.prepare('SELECT full_name FROM users WHERE id = ? AND tenant_id = ?').get(auth.userId, auth.tenantId) as { full_name: string } | undefined;
  writeAuditLog(db, {
    tenantId: auth.tenantId,
    actorId: auth.userId,
    actorName: actor?.full_name ?? null,
    actorRole: auth.role,
    action: 'team.member_updated',
    targetType: 'user',
    targetId: targetUserId,
    metadata: { role: nextRole, isActive: Boolean(nextActive) },
  });

  const updated = db.prepare(`
    SELECT u.*, b.name AS branch_name
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.id = ? AND u.tenant_id = ?
  `).get(targetUserId, auth.tenantId) as Record<string, unknown>;

  return mapUser(updated);
}

export function listAuditLogsForUser(db: DatabaseSync, auth: AuthContext): AuditLogEntry[] {
  if (!hasPermission(auth.role, 'audit:read')) {
    throw new ServiceError(403, 'Audit logs are restricted to dealership owners and managers.');
  }

  const rows = db.prepare(`
    SELECT * FROM audit_logs
    WHERE tenant_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `).all(auth.tenantId) as Array<Record<string, unknown>>;

  return rows.map(mapAuditLog);
}
