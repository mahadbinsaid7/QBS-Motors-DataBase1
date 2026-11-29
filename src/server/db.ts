import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function hashPasswordSync(password: string): string {
  const salt = randomUUID().replace(/-/g, '');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const targetPath = dbPath ?? process.env.DATABASE_PATH ?? path.resolve(process.cwd(), 'data', 'leadpilot.db');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      city TEXT NOT NULL DEFAULT 'Lahore',
      phone TEXT NOT NULL,
      default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'ur')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS branches (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      is_main INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_branches_tenant_id ON branches(tenant_id);

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'sales_agent')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur')),
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_users_tenant_id ON users(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users(tenant_id, role);

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
      plan TEXT NOT NULL CHECK (plan IN ('starter', 'professional', 'business')),
      status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled', 'suspended')),
      price_pkr INTEGER NOT NULL,
      max_agents INTEGER NOT NULL,
      max_branches INTEGER NOT NULL,
      ai_enabled INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
      trial_ends_at TEXT NOT NULL,
      current_period_end TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pipeline_stages (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      position INTEGER NOT NULL,
      is_won INTEGER NOT NULL DEFAULT 0,
      is_lost INTEGER NOT NULL DEFAULT 0,
      UNIQUE (tenant_id, slug)
    );
    CREATE INDEX IF NOT EXISTS idx_pipeline_stages_tenant ON pipeline_stages(tenant_id, position);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON audit_logs(tenant_id, created_at DESC);
  `);

  seedInitialTenants(db);
  return db;
}

export const DEFAULT_PIPELINE_STAGES = [
  { name: 'New', slug: 'new', position: 1, isWon: 0, isLost: 0 },
  { name: 'Contacted', slug: 'contacted', position: 2, isWon: 0, isLost: 0 },
  { name: 'Interested', slug: 'interested', position: 3, isWon: 0, isLost: 0 },
  { name: 'Test Drive', slug: 'test_drive', position: 4, isWon: 0, isLost: 0 },
  { name: 'Negotiating', slug: 'negotiating', position: 5, isWon: 0, isLost: 0 },
  { name: 'Sold', slug: 'sold', position: 6, isWon: 1, isLost: 0 },
  { name: 'Lost', slug: 'lost', position: 7, isWon: 0, isLost: 1 },
] as const;

export function insertDefaultStages(db: DatabaseSync, tenantId: string): void {
  const stmt = db.prepare(`
    INSERT INTO pipeline_stages (id, tenant_id, name, slug, position, is_won, is_lost)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const stage of DEFAULT_PIPELINE_STAGES) {
    stmt.run(randomUUID(), tenantId, stage.name, stage.slug, stage.position, stage.isWon, stage.isLost);
  }
}

function seedInitialTenants(db: DatabaseSync): void {
  const existing = db.prepare('SELECT COUNT(*) as count FROM tenants').get() as { count: number };
  if (existing.count > 0) return;

  const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const demoHash = hashPasswordSync(randomUUID());

  // Tenant 1: Lahore Motors (Business Plan, Multi-Branch)
  const t1Id = '11111111-1111-4111-8111-111111111111';
  const t1MainBranch = '11111111-aaaa-4111-8111-111111111111';
  const t1SecondBranch = '11111111-bbbb-4111-8111-111111111111';
  const t1OwnerId = '11111111-0001-4111-8111-111111111111';
  const t1ManagerId = '11111111-0002-4111-8111-111111111111';
  const t1AgentId = '11111111-0003-4111-8111-111111111111';

  db.prepare(`
    INSERT INTO tenants (id, name, slug, city, phone, default_language)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(t1Id, 'Lahore Motors', 'lahore-motors', 'Lahore', '0300-4112233', 'en');

  db.prepare(`
    INSERT INTO branches (id, tenant_id, name, city, address, phone, is_main)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(t1MainBranch, t1Id, 'Jail Road Main Showroom', 'Lahore', '48-A Jail Road, Shadman, Lahore', '042-37551100', 1);

  db.prepare(`
    INSERT INTO branches (id, tenant_id, name, city, address, phone, is_main)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(t1SecondBranch, t1Id, 'DHA Phase 5 Galleria', 'Lahore', 'Plot 14 Commercial, DHA Phase 5, Lahore', '042-37189922', 0);

  db.prepare(`
    INSERT INTO subscriptions (id, tenant_id, plan, status, price_pkr, max_agents, max_branches, ai_enabled, payment_method, trial_ends_at, current_period_end)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), t1Id, 'business', 'active', 11999, 25, 10, 1, 'bank_transfer', trialEnd, periodEnd);

  const insertUser = db.prepare(`
    INSERT INTO users (id, tenant_id, branch_id, role, full_name, email, phone, password_hash, preferred_language, is_active, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en', 1, 1)
  `);

  insertUser.run(t1OwnerId, t1Id, t1MainBranch, 'owner', 'Bilal Ahmed', 'bilal@lahoremotors.pk', '0300-4112233', demoHash);
  insertUser.run(t1ManagerId, t1Id, t1MainBranch, 'manager', 'Saad Tariq', 'saad@lahoremotors.pk', '0321-4455667', demoHash);
  insertUser.run(t1AgentId, t1Id, t1SecondBranch, 'sales_agent', 'Hamza Khan', 'hamza@lahoremotors.pk', '0333-8899001', demoHash);

  insertDefaultStages(db, t1Id);

  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, tenant_id, actor_id, actor_name, actor_role, action, target_type, target_id, metadata)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run(
    randomUUID(),
    t1Id,
    t1OwnerId,
    'Bilal Ahmed',
    'owner',
    'tenant.provisioned',
    'tenant',
    t1Id,
    JSON.stringify({ plan: 'business', city: 'Lahore' })
  );
  insertAudit.run(
    randomUUID(),
    t1Id,
    t1OwnerId,
    'Bilal Ahmed',
    'owner',
    'branch.created',
    'branch',
    t1SecondBranch,
    JSON.stringify({ branchName: 'DHA Phase 5 Galleria' })
  );

  // Tenant 2: Islamabad Auto Hub (Starter Trial Plan)
  const t2Id = '22222222-2222-4222-8222-222222222222';
  const t2MainBranch = '22222222-aaaa-4222-8222-222222222222';
  const t2OwnerId = '22222222-0001-4222-8222-222222222222';
  const t2AgentId = '22222222-0002-4222-8222-222222222222';

  db.prepare(`
    INSERT INTO tenants (id, name, slug, city, phone, default_language)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(t2Id, 'Islamabad Auto Hub', 'islamabad-auto-hub', 'Islamabad', '0334-5566778', 'en');

  db.prepare(`
    INSERT INTO branches (id, tenant_id, name, city, address, phone, is_main)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(t2MainBranch, t2Id, 'G-11 Markaz Showroom', 'Islamabad', 'Plaza 7, G-11 Markaz, Islamabad', '051-2299441', 1);

  db.prepare(`
    INSERT INTO subscriptions (id, tenant_id, plan, status, price_pkr, max_agents, max_branches, ai_enabled, payment_method, trial_ends_at, current_period_end)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), t2Id, 'starter', 'trialing', 2999, 2, 1, 0, 'jazzcash', trialEnd, trialEnd);

  insertUser.run(t2OwnerId, t2Id, t2MainBranch, 'owner', 'Ayesha Siddiqui', 'ayesha@isbautohub.pk', '0334-5566778', demoHash);
  insertUser.run(t2AgentId, t2Id, t2MainBranch, 'sales_agent', 'Zain Ali', 'zain@isbautohub.pk', '0345-1122998', demoHash);

  insertDefaultStages(db, t2Id);

  insertAudit.run(
    randomUUID(),
    t2Id,
    t2OwnerId,
    'Ayesha Siddiqui',
    'owner',
    'tenant.provisioned',
    'tenant',
    t2Id,
    JSON.stringify({ plan: 'starter', city: 'Islamabad' })
  );
}
