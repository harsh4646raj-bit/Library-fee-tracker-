import { Router } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { backupDatabaseToFile } from '../db.js';
import type { LibraryService } from '../services/libraryService.js';

const settingsPatchSchema = z.object({
  centre_name: z.string().min(1).max(120).optional(),
  centre_phone: z.string().trim().regex(/^(\d{10,15})?$/, 'Centre phone must contain 10 to 15 digits only').optional(),
  centre_address: z.string().max(300).optional(),
  currency_symbol: z.string().min(1).max(8).optional(),
  country_code: z.string().trim().regex(/^\d{1,5}$/, 'Country code must contain digits only').optional(),
  receipt_prefix: z.string().min(1).max(12).optional(),
  expiring_soon_days: z.number().int().min(0).max(60).optional(),
  grace_period_days: z.number().int().min(0).max(60).optional(),
  auto_prompt_phone_receipt: z.boolean().optional(),
  template_receipt: z.string().min(1).max(2000).optional(),
  template_expiring: z.string().min(1).max(2000).optional(),
  template_overdue: z.string().min(1).max(2000).optional(),
  template_balance_due: z.string().min(1).max(2000).optional(),
});

export function createSettingsRouter(service: LibraryService, db: DatabaseSync): Router {
  const router = Router();

  router.get('/settings', (_req, res) => {
    res.json(service.getSettings());
  });

  router.put('/settings', (req, res) => {
    const parsed = settingsPatchSchema.parse(req.body);
    res.json(service.updateSettings(parsed));
  });

  router.get('/backup', (_req, res, next) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const tmpFile = path.join(os.tmpdir(), `library-backup-${stamp}.db`);
    try {
      backupDatabaseToFile(db, tmpFile);
      res.download(tmpFile, `library-backup-${stamp.slice(0, 10)}.db`, (err) => {
        fs.unlink(tmpFile, () => {});
        if (err && !res.headersSent) next(err);
      });
    } catch (err) {
      fs.unlink(tmpFile, () => {});
      next(err);
    }
  });

  return router;
}
