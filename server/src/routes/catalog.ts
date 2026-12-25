import { Router } from 'express';
import { z } from 'zod';
import type { LibraryService } from '../services/libraryService.js';

const shiftCreateSchema = z.object({
  name: z.string().min(1).max(60),
  start_minute: z.number().int().min(0).max(1439),
  end_minute: z.number().int().min(0).max(1439),
  default_monthly_fee: z.number().int().min(0),
  color: z.string().min(4).max(20).optional(),
});

const shiftUpdateSchema = shiftCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

const seatCreateSchema = z.object({
  seat_number: z.string().min(1).max(20),
  zone: z.string().max(40).optional(),
  notes: z.string().max(200).optional(),
});

const seatBulkSchema = z.object({
  prefix: z.string().max(10).optional(),
  from: z.number().int().min(1),
  to: z.number().int().min(1),
  zone: z.string().max(40).optional(),
});

const seatUpdateSchema = seatCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

export function createCatalogRouter(service: LibraryService): Router {
  const router = Router();

  // Shifts
  router.get('/shifts', (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    res.json(service.listShifts(includeInactive));
  });

  router.post('/shifts', (req, res) => {
    const parsed = shiftCreateSchema.parse(req.body);
    res.status(201).json(service.createShift(parsed));
  });

  router.put('/shifts/:id', (req, res) => {
    const parsed = shiftUpdateSchema.parse(req.body);
    res.json(service.updateShift(Number(req.params.id), parsed));
  });

  router.delete('/shifts/:id', (req, res) => {
    res.json(service.deleteShift(Number(req.params.id)));
  });

  // Seats
  router.get('/seats', (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    res.json(service.listSeats(includeInactive));
  });

  router.get('/seats/matrix', (req, res) => {
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;
    res.json(service.getSeatMatrix(date));
  });

  router.post('/seats', (req, res) => {
    const parsed = seatCreateSchema.parse(req.body);
    res.status(201).json(service.createSeat(parsed));
  });

  router.post('/seats/bulk', (req, res) => {
    const parsed = seatBulkSchema.parse(req.body);
    res.status(201).json(service.bulkCreateSeats(parsed));
  });

  router.post('/seats/bulk-remove', (req, res) => {
    const parsed = z
      .object({
        prefix: z.string().max(10).optional(),
        from: z.number().int().min(1),
        to: z.number().int().min(1),
      })
      .parse(req.body);
    res.json(service.bulkRemoveSeats(parsed));
  });

  router.put('/seats/:id', (req, res) => {
    const parsed = seatUpdateSchema.parse(req.body);
    res.json(service.updateSeat(Number(req.params.id), parsed));
  });

  return router;
}
