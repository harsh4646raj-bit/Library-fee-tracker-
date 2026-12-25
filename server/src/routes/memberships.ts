import { Router } from 'express';
import { z } from 'zod';
import type { LibraryService } from '../services/libraryService.js';
import { membershipDraftSchema } from './students.js';

const renewSchema = membershipDraftSchema.extend({
  student_id: z.number().int().positive(),
  renewed_from_id: z.number().int().positive().nullable().optional(),
});

const availabilitySchema = z.object({
  seat_id: z.number().int().positive(),
  shift_id: z.number().int().positive(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  duration_months: z.number().int().min(1).max(60),
  exclude_membership_id: z.number().int().positive().optional(),
});

export function createMembershipsRouter(service: LibraryService): Router {
  const router = Router();

  router.post('/memberships/check-availability', (req, res) => {
    const parsed = availabilitySchema.parse(req.body);
    res.json(service.checkAvailability(parsed));
  });

  router.post('/memberships/renew', (req, res) => {
    const parsed = renewSchema.parse(req.body);
    res.status(201).json(service.renewMembership(parsed));
  });

  router.post('/memberships/:id/cancel', (req, res) => {
    res.json(service.cancelMembership(Number(req.params.id)));
  });

  return router;
}
