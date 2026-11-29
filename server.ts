import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { ZodError } from 'zod';
import {
  type AuthContext,
  createBranchForTenant,
  getSessionBundle,
  inviteMemberForTenant,
  listAuditLogsForUser,
  listBranchesForTenant,
  listDemoAccounts,
  listTeamForUser,
  loginWithDemoAccount,
  loginWithPassword,
  ServiceError,
  signupDealership,
  updateBranchForTenant,
  updateMemberForTenant,
  updateTenantForOwner,
  verifyToken,
} from './src/server/auth';
import { createDatabase } from './src/server/db';

interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

const PORT = Number(process.env.PORT ?? 3000);
const db = createDatabase();

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.auth = {
    userId: payload.userId,
    tenantId: payload.tenantId,
    role: payload.role,
  };
  next();
}

function handleError(err: unknown, res: Response): void {
  if (err instanceof ServiceError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    res.status(400).json({ error: firstIssue?.message ?? 'Invalid input payload.', issues: err.issues });
    return;
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Internal server error.' });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'leadpilot-ai', phase: 1 });
  });

  // Public auth & demo discovery routes
  app.get('/api/demo-accounts', (_req, res) => {
    try {
      res.json({ accounts: listDemoAccounts(db) });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post('/api/auth/signup', (req, res) => {
    try {
      const result = signupDealership(db, req.body);
      res.status(201).json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const result = loginWithPassword(db, req.body);
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post('/api/auth/demo-login', (req, res) => {
    try {
      const result = loginWithDemoAccount(db, req.body);
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Protected session & workspace routes
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json(getSessionBundle(db, req.auth!));
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch('/api/tenant', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const tenant = updateTenantForOwner(db, req.auth!, req.body);
      res.json({ tenant });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get('/api/branches', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json({ branches: listBranchesForTenant(db, req.auth!) });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post('/api/branches', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const branch = createBranchForTenant(db, req.auth!, req.body);
      res.status(201).json({ branch });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch('/api/branches/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const branch = updateBranchForTenant(db, req.auth!, String(req.params.id), req.body);
      res.json({ branch });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get('/api/team', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json({ members: listTeamForUser(db, req.auth!) });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post('/api/team', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const member = inviteMemberForTenant(db, req.auth!, req.body);
      res.status(201).json({ member });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch('/api/team/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const member = updateMemberForTenant(db, req.auth!, String(req.params.id), req.body);
      res.json({ member });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get('/api/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json({ logs: listAuditLogsForUser(db, req.auth!) });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get('/api/schema-sql', requireAuth, (_req, res) => {
    try {
      const sqlPath = path.resolve(process.cwd(), 'supabase', 'migrations', '001_initial_schema.sql');
      const sql = fs.readFileSync(sqlPath, 'utf8');
      res.json({ filename: '001_initial_schema.sql', sql });
    } catch (err) {
      handleError(err, res);
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LeadPilot AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
