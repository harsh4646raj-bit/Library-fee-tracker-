import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { z } from 'zod';
import { AppError, LibraryService } from './services/libraryService.js';
import {
  clearSession,
  createSession,
  hashPin,
  isPinEnabled,
  isRequestAuthenticated,
  requireAuthMiddleware,
  verifyConfiguredPin,
} from './auth.js';
import { createSettingsRouter } from './routes/settings.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createStudentsRouter } from './routes/students.js';
import { createMembershipsRouter } from './routes/memberships.js';
import { createPaymentsRouter } from './routes/payments.js';

export function createApp(db: DatabaseSync): express.Express {
  const app = express();
  const service = new LibraryService(db);

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Auth / Admin PIN routes (open)
  app.get('/api/auth/status', (req, res) => {
    const enabled = isPinEnabled(db);
    const authenticated = isRequestAuthenticated(db, req);
    res.json({ pin_enabled: enabled, authenticated });
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = z.object({ pin: z.string().min(4).max(20) }).parse(req.body);
    if (!isPinEnabled(db)) {
      createSession(res);
      res.json({ ok: true, authenticated: true });
      return;
    }
    if (!verifyConfiguredPin(db, parsed.pin)) {
      res.status(401).json({ error: 'Incorrect Admin PIN' });
      return;
    }
    createSession(res);
    res.json({ ok: true, authenticated: true });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSession(req, res);
    res.json({ ok: true });
  });

  // Require session cookie when Admin PIN is configured
  app.use('/api', requireAuthMiddleware(db));

  app.put('/api/auth/pin', (req, res) => {
    const parsed = z
      .object({
        current_pin: z.string().optional(),
        new_pin: z.string().regex(/^(\d{4,12})?$/, 'PIN must be 4 to 12 digits (or empty to disable)'),
      })
      .parse(req.body);

    if (isPinEnabled(db)) {
      if (!parsed.current_pin || !verifyConfiguredPin(db, parsed.current_pin)) {
        res.status(401).json({ error: 'Current PIN is incorrect' });
        return;
      }
    }

    const nextHash = parsed.new_pin ? hashPin(parsed.new_pin) : '';
    db.prepare('UPDATE settings SET admin_pin_hash = ? WHERE id = 1').run(nextHash);
    if (nextHash) {
      createSession(res);
    } else {
      clearSession(req, res);
    }
    res.json({ ok: true, pin_enabled: Boolean(nextHash) });
  });

  app.use('/api', createSettingsRouter(service, db));
  app.use('/api', createCatalogRouter(service));
  app.use('/api', createStudentsRouter(service));
  app.use('/api', createMembershipsRouter(service));
  app.use('/api', createPaymentsRouter(service));

  // Serve built frontend in production
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
        details: err.issues,
      });
      return;
    }
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message, details: err.details });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
