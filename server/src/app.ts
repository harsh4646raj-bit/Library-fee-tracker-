import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { AppError, LibraryService } from './services/libraryService.js';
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
