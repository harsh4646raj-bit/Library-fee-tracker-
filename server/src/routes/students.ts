import { Router } from 'express';
import { z } from 'zod';
import type { LibraryService } from '../services/libraryService.js';

export const paymentMethodSchema = z.enum(['cash', 'upi', 'card', 'bank_transfer', 'other']);

export const membershipDraftSchema = z.object({
  seat_id: z.number().int().positive(),
  shift_id: z.number().int().positive().optional(),
  shift_ids: z.array(z.number().int().positive()).min(1).max(10).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  duration_months: z.number().int().min(1).max(60),
  total_fee: z.number().int().min(0).optional(),
  discount: z.number().int().min(0).optional(),
  notes: z.string().max(300).optional(),
  initial_payment: z
    .object({
      amount: z.number().int().min(0),
      payment_method: paymentMethodSchema,
      reference_note: z.string().max(120).optional(),
    })
    .optional(),
});

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\d{10,15}$/, 'Phone must contain 10 to 15 digits only');

const aadhaarSchema = z
  .string()
  .trim()
  .regex(/^(\d{4,12})?$/, 'Aadhaar must contain digits only (4 to 12 digits)');

const createStudentSchema = z.object({
  full_name: z.string().min(1).max(120),
  phone: phoneSchema,
  email: z.string().max(120).optional(),
  address: z.string().max(300).optional(),
  id_proof_note: aadhaarSchema.optional(),
  notes: z.string().max(400).optional(),
  joined_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  membership: membershipDraftSchema.optional(),
});

const updateStudentSchema = z.object({
  full_name: z.string().min(1).max(120).optional(),
  phone: phoneSchema.optional(),
  email: z.string().max(120).optional(),
  address: z.string().max(300).optional(),
  id_proof_note: aadhaarSchema.optional(),
  status: z.enum(['active', 'inactive']).optional(),
  notes: z.string().max(400).optional(),
});

export function createStudentsRouter(service: LibraryService): Router {
  const router = Router();

  router.get('/students', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    res.json(service.listStudents(q, status));
  });

  router.post('/students', (req, res) => {
    const parsed = createStudentSchema.parse(req.body);
    res.status(201).json(service.createStudentWithAdmission(parsed));
  });

  router.get('/students/:id', (req, res) => {
    res.json(service.getStudentDetail(Number(req.params.id)));
  });

  router.put('/students/:id', (req, res) => {
    const parsed = updateStudentSchema.parse(req.body);
    res.json(service.updateStudent(Number(req.params.id), parsed));
  });

  router.delete('/students/:id', (req, res) => {
    res.json(service.deleteStudent(Number(req.params.id)));
  });

  return router;
}
