import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { openDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';

describe('REST API integration', () => {
  let server: Server;
  let baseUrl: string;

  before(async () => {
    const db = openDatabase(':memory:');
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(() => {
    server.close();
  });

  it('handles full admission, overlap 409, renewal, partial payment, void, and CSV export', async () => {
    const req = async (method: string, path: string, body?: unknown) => {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        // non-json response (e.g. csv)
      }
      return { status: res.status, json, text };
    };

    // Bulk create seats
    const bulkRes = await req('POST', '/api/seats/bulk', { from: 1, to: 4, zone: 'General' });
    assert.equal(bulkRes.status, 201);
    const seat1 = (bulkRes.json as { seats: Array<{ id: number }> }).seats[0];

    // Fetch shifts
    const shiftsRes = await req('GET', '/api/shifts');
    assert.equal(shiftsRes.status, 200);
    const shifts = shiftsRes.json as Array<{ id: number; name: string }>;
    const morning = shifts.find((s) => s.name === 'Morning')!;
    const fullDay = shifts.find((s) => s.name === 'Full Day')!;

    // Admit student with partial payment
    const admitRes = await req('POST', '/api/students', {
      full_name: 'Neha Verma',
      phone: '9876543210',
      membership: {
        seat_id: seat1.id,
        shift_id: morning.id,
        start_date: '2026-12-01',
        duration_months: 1,
        initial_payment: { amount: 30000, payment_method: 'upi' },
      },
    });
    assert.equal(admitRes.status, 201);
    const admitted = admitRes.json as {
      student: { id: number };
      membership: { id: number; balance_due: number };
      receiptPayload: { whatsappUrl: string };
    };
    assert.equal(admitted.membership.balance_due, 30000);
    assert.ok(admitted.receiptPayload.whatsappUrl.includes('wa.me/919876543210'));

    // Conflict 409 on Full Day same seat
    const conflictRes = await req('POST', '/api/students', {
      full_name: 'Overlap User',
      phone: '9999988888',
      membership: {
        seat_id: seat1.id,
        shift_id: fullDay.id,
        start_date: '2026-12-10',
        duration_months: 1,
      },
    });
    assert.equal(conflictRes.status, 409);

    // Reject alphabets in phone and Aadhaar
    const badPhoneRes = await req('POST', '/api/students', {
      full_name: 'Bad Phone',
      phone: '98abc43210',
    });
    assert.equal(badPhoneRes.status, 400);

    const badAadhaarRes = await req('POST', '/api/students', {
      full_name: 'Bad Aadhaar',
      phone: '9876543211',
      id_proof_note: '1234abcd',
    });
    assert.equal(badAadhaarRes.status, 400);

    // Overpayment 400
    const overpayRes = await req('POST', '/api/payments', {
      membership_id: admitted.membership.id,
      amount: 50000,
      payment_method: 'cash',
    });
    assert.equal(overpayRes.status, 400);

    // Complete balance payment
    const pay2 = await req('POST', '/api/payments', {
      membership_id: admitted.membership.id,
      amount: 30000,
      payment_method: 'cash',
    });
    assert.equal(pay2.status, 201);
    const p2Data = pay2.json as { payment: { id: number }; membership: { balance_due: number } };
    assert.equal(p2Data.membership.balance_due, 0);

    // Void payment -> balance restored
    const voidRes = await req('POST', `/api/payments/${p2Data.payment.id}/void`, { reason: 'Entered twice' });
    assert.equal(voidRes.status, 200);
    assert.equal((voidRes.json as { membership: { balance_due: number } }).membership.balance_due, 30000);

    // Dues endpoint shows pending balance
    const duesRes = await req('GET', '/api/dues');
    assert.equal(duesRes.status, 200);
    assert.equal((duesRes.json as unknown[]).length, 1);

    // CSV export
    const csvRes = await req('GET', '/api/payments/export.csv');
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.text.includes('Receipt Number'));
    assert.ok(csvRes.text.includes('Neha Verma'));

    // Renew for 3 months
    const renewRes = await req('POST', '/api/memberships/renew', {
      student_id: admitted.student.id,
      renewed_from_id: admitted.membership.id,
      seat_id: seat1.id,
      shift_id: morning.id,
      start_date: '2027-01-01',
      duration_months: 3,
      initial_payment: { amount: 180000, payment_method: 'upi' },
    });
    assert.equal(renewRes.status, 201);
    assert.equal((renewRes.json as { membership: { end_date: string } }).membership.end_date, '2027-03-31');

    // Dashboard check
    const dashRes = await req('GET', '/api/dashboard');
    assert.equal(dashRes.status, 200);

    // Delete student permanently cascades memberships & payments
    const delRes = await req('DELETE', `/api/students/${admitted.student.id}`);
    assert.equal(delRes.status, 200);
    assert.equal((delRes.json as { deleted: boolean }).deleted, true);

    const afterDelRes = await req('GET', `/api/students/${admitted.student.id}`);
    assert.equal(afterDelRes.status, 404);
  });

  it('supports multi-shift admission with combined checkout payment and blocks overlapping shift combos', async () => {
    const req = async (method: string, path: string, body?: unknown) => {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      return { status: res.status, json };
    };

    const seats = (await req('GET', '/api/seats')).json as Array<{ id: number }>;
    const shifts = (await req('GET', '/api/shifts')).json as Array<{ id: number; name: string }>;
    const morning = shifts.find((s) => s.name === 'Morning')!;
    const evening = shifts.find((s) => s.name === 'Evening')!;
    const fullDay = shifts.find((s) => s.name === 'Full Day')!;

    // Reject overlapping combo (Morning + Full Day)
    const badCombo = await req('POST', '/api/students', {
      full_name: 'Bad Combo',
      phone: '9876543299',
      membership: {
        seat_id: seats[1].id,
        shift_ids: [morning.id, fullDay.id],
        start_date: '2026-12-01',
        duration_months: 1,
      },
    });
    assert.equal(badCombo.status, 409);

    // Admit into Morning + Evening with single combined checkout payment (₹1,000 paid, ₹200 due)
    const multiRes = await req('POST', '/api/students', {
      full_name: 'Arjun Multi',
      phone: '9876543288',
      membership: {
        seat_id: seats[1].id,
        shift_ids: [morning.id, evening.id],
        start_date: '2026-12-01',
        duration_months: 1,
        initial_payment: { amount: 100000, payment_method: 'upi' },
      },
    });
    assert.equal(multiRes.status, 201);
    const data = multiRes.json as {
      student: { id: number };
      receiptPayload: { shiftName: string; amountPaid: number; balanceDue: number; renderedMessage: string };
    };
    assert.equal(data.receiptPayload.shiftName, 'Morning + Evening');
    assert.equal(data.receiptPayload.amountPaid, 100000);
    assert.equal(data.receiptPayload.balanceDue, 20000);
    assert.ok(data.receiptPayload.renderedMessage.includes('Morning + Evening'));

    const detail = (await req('GET', `/api/students/${data.student.id}`)).json as {
      active_shift_names: string[];
      total_balance_due: number;
    };
    assert.deepEqual(detail.active_shift_names.sort(), ['Evening', 'Morning']);
    assert.equal(detail.total_balance_due, 20000);
  });
});
