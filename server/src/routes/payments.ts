import { Router } from 'express';
import { z } from 'zod';
import { fromMinorUnits } from '../../../shared/index.js';
import type { LibraryService } from '../services/libraryService.js';
import { paymentMethodSchema } from './students.js';

const recordPaymentSchema = z.object({
  membership_id: z.number().int().positive(),
  amount: z.number().int().positive(),
  payment_method: paymentMethodSchema,
  reference_note: z.string().max(120).optional(),
  paid_at: z.string().optional(),
});

const voidPaymentSchema = z.object({
  reason: z.string().min(1).max(200),
});

function escapeCsv(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function createPaymentsRouter(service: LibraryService): Router {
  const router = Router();

  router.get('/payments/export.csv', (req, res) => {
    const payments = service.listPayments({
      from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
      to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      method: typeof req.query.method === 'string' ? req.query.method : undefined,
      includeVoided: req.query.includeVoided === 'true',
    });

    const header = [
      'Receipt Number',
      'Paid At',
      'Student Code',
      'Student Name',
      'Phone',
      'Seat',
      'Shift',
      'Period Start',
      'Expiry Date',
      'Amount',
      'Method',
      'Reference',
      'Remaining Balance',
      'Voided',
      'Void Reason',
    ].join(',');

    const lines = payments.map((p) =>
      [
        p.receipt_number,
        p.paid_at,
        p.student_code,
        p.student_name,
        p.student_phone,
        p.seat_number,
        p.shift_name,
        p.start_date,
        p.end_date,
        fromMinorUnits(p.amount).toFixed(2),
        p.payment_method,
        p.reference_note,
        fromMinorUnits(p.balance_due).toFixed(2),
        p.is_voided ? 'YES' : 'NO',
        p.void_reason,
      ]
        .map(escapeCsv)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="payments-export.csv"');
    res.send([header, ...lines].join('\n'));
  });

  router.get('/payments', (req, res) => {
    const payments = service.listPayments({
      from: typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined,
      to: typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined,
      method: typeof req.query.method === 'string' ? req.query.method : undefined,
      includeVoided: req.query.includeVoided === 'true',
    });
    res.json(payments);
  });

  router.get('/payments/:id/receipt', (req, res) => {
    res.json(service.buildReceiptPayload(Number(req.params.id)));
  });

  router.post('/payments', (req, res) => {
    const parsed = recordPaymentSchema.parse(req.body);
    res.status(201).json(service.recordPayment(parsed));
  });

  router.post('/payments/:id/void', (req, res) => {
    const parsed = voidPaymentSchema.parse(req.body);
    res.json(service.voidPayment(Number(req.params.id), parsed.reason));
  });

  router.get('/dues', (_req, res) => {
    res.json(service.listPendingDues());
  });

  router.get('/dashboard', (req, res) => {
    const today = typeof req.query.today === 'string' && req.query.today ? req.query.today : undefined;
    res.json(service.getDashboard(today));
  });

  return router;
}
