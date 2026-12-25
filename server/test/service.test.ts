import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { LibraryService, ConflictError, ValidationError } from '../src/services/libraryService.js';

describe('LibraryService', () => {
  let service: LibraryService;

  beforeEach(() => {
    const db = openDatabase(':memory:');
    service = new LibraryService(db);
  });

  it('bulk creates seats and skips duplicates', () => {
    const r1 = service.bulkCreateSeats({ from: 1, to: 5, zone: 'AC' });
    assert.equal(r1.created, 5);
    assert.equal(r1.skipped, 0);

    const r2 = service.bulkCreateSeats({ from: 3, to: 7, zone: 'AC' });
    assert.equal(r2.created, 2);
    assert.equal(r2.skipped, 3);
  });

  it('allows non-overlapping shifts on same seat and rejects overlapping shifts', () => {
    const [seat1] = service.bulkCreateSeats({ from: 1, to: 1 }).seats;
    const shifts = service.listShifts();
    const morning = shifts.find((s) => s.name === 'Morning')!;
    const afternoon = shifts.find((s) => s.name === 'Afternoon')!;
    const fullDay = shifts.find((s) => s.name === 'Full Day')!;

    // Student A: Morning (06:00-12:00)
    service.createStudentWithAdmission({
      full_name: 'Aarav',
      phone: '9876543210',
      membership: {
        seat_id: seat1.id,
        shift_id: morning.id,
        start_date: '2026-12-01',
        duration_months: 1,
        initial_payment: { amount: 60000, payment_method: 'upi' },
      },
    });

    // Student B: Afternoon (12:00-18:00) -> OK (adjacent, non-overlapping)
    service.createStudentWithAdmission({
      full_name: 'Diya',
      phone: '9876500001',
      membership: {
        seat_id: seat1.id,
        shift_id: afternoon.id,
        start_date: '2026-12-01',
        duration_months: 1,
      },
    });

    // Student C: Full Day (06:00-22:00) -> ConflictError!
    assert.throws(
      () =>
        service.createStudentWithAdmission({
          full_name: 'Kabir',
          phone: '9876500002',
          membership: {
            seat_id: seat1.id,
            shift_id: fullDay.id,
            start_date: '2026-12-10',
            duration_months: 1,
          },
        }),
      ConflictError,
    );
  });

  it('supports month-based renewals, partial payments, overpayment rejection, and voiding', () => {
    const [seat1] = service.bulkCreateSeats({ from: 1, to: 1 }).seats;
    const morning = service.listShifts().find((s) => s.name === 'Morning')!;

    const admitted = service.createStudentWithAdmission({
      full_name: 'Riya Sharma',
      phone: '9876543210',
      membership: {
        seat_id: seat1.id,
        shift_id: morning.id,
        start_date: '2026-12-01',
        duration_months: 1,
        initial_payment: { amount: 40000, payment_method: 'cash' },
      },
    });

    assert.equal(admitted.membership?.end_date, '2026-12-31');
    assert.equal(admitted.membership?.balance_due, 20000);
    assert.equal(admitted.membership?.payment_status, 'partial');
    assert.ok(admitted.receiptPayload?.renderedMessage.includes('31 Dec 2026'));
    assert.ok(admitted.receiptPayload?.whatsappUrl?.includes('wa.me/919876543210'));

    // Reject overpayment
    assert.throws(
      () =>
        service.recordPayment({
          membership_id: admitted.membership!.id,
          amount: 25000,
          payment_method: 'upi',
        }),
      ValidationError,
    );

    // Clear remaining balance
    const p2 = service.recordPayment({
      membership_id: admitted.membership!.id,
      amount: 20000,
      payment_method: 'upi',
      reference_note: 'UTR123',
    });
    assert.equal(p2.membership.balance_due, 0);
    assert.equal(p2.membership.payment_status, 'paid');
    assert.equal(p2.payment.receipt_number.endsWith('0002'), true);

    // Void second payment -> restores ₹200 balance due
    const voided = service.voidPayment(p2.payment.id, 'Duplicate entry');
    assert.equal(voided.payment.is_voided, true);
    assert.equal(voided.membership.balance_due, 20000);
    assert.equal(voided.membership.payment_status, 'partial');

    // Renew seamlessly for 3 months starting Jan 1, 2027
    const renewed = service.renewMembership({
      student_id: admitted.student.id,
      renewed_from_id: admitted.membership!.id,
      seat_id: seat1.id,
      shift_id: morning.id,
      start_date: '2027-01-01',
      duration_months: 3,
      initial_payment: { amount: 180000, payment_method: 'upi' },
    });
    assert.equal(renewed.membership.end_date, '2027-03-31');
    assert.equal(renewed.membership.net_fee, 180000);
    assert.equal(renewed.membership.balance_due, 0);

    // Advance renewal updates student's paid_until and latest_membership
    const detail = service.getStudentDetail(admitted.student.id, '2026-12-10');
    assert.equal(detail.paid_until, '2027-03-31');
    assert.equal(detail.latest_membership?.end_date, '2027-03-31');
    const summary = service.listStudents('Riya', 'all', '2026-12-10')[0];
    assert.equal(summary.paid_until, '2027-03-31');
    assert.equal(summary.latest_membership?.end_date, '2027-03-31');

    // Voiding a future advance payment removes it from Dashboard & Pending Dues
    service.voidPayment(renewed.payment!.id, 'Advance cancelled');
    const dashAfterVoid = service.getDashboard('2026-12-10');
    assert.equal(
      dashAfterVoid.pending_dues.some((m) => m.id === renewed.membership.id),
      false,
    );
    // Current month's partial balance (₹200) remains in pending dues
    assert.equal(
      dashAfterVoid.pending_dues.some((m) => m.id === admitted.membership!.id),
      true,
    );

    // Even after cancelling current month (student left mid-month), its balance stays synced in dues
    service.cancelMembership(admitted.membership!.id);
    const duesAfterLeave = service.listPendingDues('2026-12-10');
    assert.equal(
      duesAfterLeave.some((m) => m.id === admitted.membership!.id),
      true,
    );
    assert.equal(
      duesAfterLeave.some((m) => m.id === renewed.membership.id),
      false,
    );
  });
});
