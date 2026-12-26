import type { DatabaseSync } from 'node:sqlite';
import {
  type AvailabilityResult,
  type ConflictDetail,
  type DashboardResponse,
  type MembershipStatus,
  type MembershipView,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentView,
  type PhoneReceiptPayload,
  type Seat,
  type SeatMatrixResponse,
  type SeatMatrixSlot,
  type Settings,
  type Shift,
  type Student,
  type StudentDetailResponse,
  type StudentStatus,
  type StudentSummary,
  PAYMENT_METHOD_LABELS,
  buildSmsUrl,
  buildWhatsAppUrl,
  computeMembershipEndDate,
  dateRangesOverlap,
  defaultRenewalStartDate,
  diffDays,
  formatDisplayDate,
  formatMoney,
  normalizePhone,
  renderTemplate,
  shiftTimesOverlap,
  todayLocalISO,
} from '../../../shared/index.js';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, message, details);
  }
}

export interface InitialPaymentInput {
  amount: number;
  payment_method: PaymentMethod;
  reference_note?: string;
}

export interface MembershipDraftInput {
  seat_id: number;
  shift_id?: number;
  shift_ids?: number[];
  start_date: string;
  duration_months: number;
  total_fee?: number;
  discount?: number;
  notes?: string;
  initial_payment?: InitialPaymentInput;
}

export interface CreateStudentInput {
  full_name: string;
  phone: string;
  email?: string;
  address?: string;
  id_proof_note?: string;
  notes?: string;
  joined_at?: string;
  membership?: MembershipDraftInput;
}

export interface RenewMembershipInput extends MembershipDraftInput {
  student_id: number;
  renewed_from_id?: number | null;
}

export interface RecordPaymentInput {
  membership_id: number;
  amount: number;
  payment_method: PaymentMethod;
  reference_note?: string;
  paid_at?: string;
}

export class LibraryService {
  constructor(private readonly db: DatabaseSync) {}

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // ---------------- SETTINGS ----------------

  getSettings(): Settings {
    const row = this.db.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError('Settings not initialized');
    const { admin_pin_hash: _pinHash, ...safe } = row;
    return {
      ...(safe as unknown as Omit<Settings, 'auto_prompt_phone_receipt'>),
      auto_prompt_phone_receipt: Boolean(row.auto_prompt_phone_receipt),
    };
  }

  updateSettings(input: Partial<Omit<Settings, 'id'>>): Settings {
    const current = this.getSettings();
    const next: Settings = {
      ...current,
      ...input,
      id: 1,
    };
    this.db.prepare(`
      UPDATE settings SET
        centre_name = ?,
        centre_phone = ?,
        centre_address = ?,
        currency_symbol = ?,
        country_code = ?,
        receipt_prefix = ?,
        expiring_soon_days = ?,
        grace_period_days = ?,
        auto_prompt_phone_receipt = ?,
        template_receipt = ?,
        template_expiring = ?,
        template_overdue = ?,
        template_balance_due = ?
      WHERE id = 1
    `).run(
      next.centre_name,
      next.centre_phone,
      next.centre_address,
      next.currency_symbol,
      next.country_code,
      next.receipt_prefix,
      next.expiring_soon_days,
      next.grace_period_days,
      next.auto_prompt_phone_receipt ? 1 : 0,
      next.template_receipt,
      next.template_expiring,
      next.template_overdue,
      next.template_balance_due,
    );
    return this.getSettings();
  }

  // ---------------- SHIFTS ----------------

  private mapShift(row: Record<string, unknown>): Shift {
    return {
      id: Number(row.id),
      name: String(row.name),
      start_minute: Number(row.start_minute),
      end_minute: Number(row.end_minute),
      default_monthly_fee: Number(row.default_monthly_fee),
      color: String(row.color),
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at),
    };
  }

  listShifts(includeInactive = false): Shift[] {
    const sql = includeInactive
      ? 'SELECT * FROM shifts ORDER BY start_minute ASC, name ASC'
      : 'SELECT * FROM shifts WHERE is_active = 1 ORDER BY start_minute ASC, name ASC';
    const rows = this.db.prepare(sql).all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapShift(r));
  }

  getShiftById(id: number): Shift {
    const row = this.db.prepare('SELECT * FROM shifts WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError(`Shift #${id} not found`);
    return this.mapShift(row);
  }

  createShift(input: {
    name: string;
    start_minute: number;
    end_minute: number;
    default_monthly_fee: number;
    color?: string;
  }): Shift {
    if (input.start_minute === input.end_minute) {
      throw new ValidationError('Shift start and end times cannot be identical');
    }
    const now = new Date().toISOString();
    try {
      const res = this.db.prepare(`
        INSERT INTO shifts (name, start_minute, end_minute, default_monthly_fee, color, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `).run(
        input.name.trim(),
        input.start_minute,
        input.end_minute,
        input.default_monthly_fee,
        input.color ?? '#2563eb',
        now,
      );
      return this.getShiftById(Number(res.lastInsertRowid));
    } catch (err) {
      if (String(err).includes('UNIQUE')) {
        throw new ConflictError(`Shift "${input.name.trim()}" already exists`);
      }
      throw err;
    }
  }

  updateShift(
    id: number,
    input: Partial<{
      name: string;
      start_minute: number;
      end_minute: number;
      default_monthly_fee: number;
      color: string;
      is_active: boolean;
    }>,
  ): Shift {
    const current = this.getShiftById(id);
    const startMin = input.start_minute ?? current.start_minute;
    const endMin = input.end_minute ?? current.end_minute;
    if (startMin === endMin) {
      throw new ValidationError('Shift start and end times cannot be identical');
    }
    try {
      this.db.prepare(`
        UPDATE shifts SET name = ?, start_minute = ?, end_minute = ?, default_monthly_fee = ?, color = ?, is_active = ?
        WHERE id = ?
      `).run(
        (input.name ?? current.name).trim(),
        startMin,
        endMin,
        input.default_monthly_fee ?? current.default_monthly_fee,
        input.color ?? current.color,
        (input.is_active ?? current.is_active) ? 1 : 0,
        id,
      );
      return this.getShiftById(id);
    } catch (err) {
      if (String(err).includes('UNIQUE')) {
        throw new ConflictError(`Shift name already exists`);
      }
      throw err;
    }
  }

  deleteShift(id: number): { deleted: boolean; deactivated: boolean } {
    this.getShiftById(id);
    const refs = this.db
      .prepare('SELECT COUNT(*) as cnt FROM memberships WHERE shift_id = ?')
      .get(id) as { cnt: number };
    if (refs.cnt > 0) {
      this.db.prepare('UPDATE shifts SET is_active = 0 WHERE id = ?').run(id);
      return { deleted: false, deactivated: true };
    }
    this.db.prepare('DELETE FROM shifts WHERE id = ?').run(id);
    return { deleted: true, deactivated: false };
  }

  // ---------------- SEATS ----------------

  private mapSeat(row: Record<string, unknown>): Seat {
    return {
      id: Number(row.id),
      seat_number: String(row.seat_number),
      zone: String(row.zone),
      is_active: Boolean(row.is_active),
      notes: String(row.notes),
      created_at: String(row.created_at),
    };
  }

  listSeats(includeInactive = false): Seat[] {
    const sql = includeInactive
      ? 'SELECT * FROM seats ORDER BY zone ASC, length(seat_number) ASC, seat_number ASC'
      : 'SELECT * FROM seats WHERE is_active = 1 ORDER BY zone ASC, length(seat_number) ASC, seat_number ASC';
    const rows = this.db.prepare(sql).all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapSeat(r));
  }

  getSeatById(id: number): Seat {
    const row = this.db.prepare('SELECT * FROM seats WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError(`Seat #${id} not found`);
    return this.mapSeat(row);
  }

  createSeat(input: { seat_number: string; zone?: string; notes?: string }): Seat {
    const now = new Date().toISOString();
    try {
      const res = this.db.prepare(`
        INSERT INTO seats (seat_number, zone, is_active, notes, created_at)
        VALUES (?, ?, 1, ?, ?)
      `).run(input.seat_number.trim(), (input.zone ?? 'General').trim() || 'General', input.notes ?? '', now);
      return this.getSeatById(Number(res.lastInsertRowid));
    } catch (err) {
      if (String(err).includes('UNIQUE')) {
        throw new ConflictError(`Seat "${input.seat_number.trim()}" already exists`);
      }
      throw err;
    }
  }

  bulkCreateSeats(input: {
    prefix?: string;
    from: number;
    to: number;
    zone?: string;
  }): { created: number; skipped: number; seats: Seat[] } {
    if (input.to < input.from || input.to - input.from > 500) {
      throw new ValidationError('Invalid seat range (max 500 seats at once)');
    }
    const prefix = (input.prefix ?? '').trim();
    const zone = (input.zone ?? 'General').trim() || 'General';
    const now = new Date().toISOString();

    return this.runInTransaction(() => {
      let created = 0;
      let skipped = 0;
      const stmt = this.db.prepare(`
        INSERT OR IGNORE INTO seats (seat_number, zone, is_active, notes, created_at)
        VALUES (?, ?, 1, '', ?)
      `);
      for (let i = input.from; i <= input.to; i++) {
        const res = stmt.run(`${prefix}${i}`, zone, now);
        if (Number(res.changes) > 0) created++;
        else skipped++;
      }
      return { created, skipped, seats: this.listSeats(true) };
    });
  }

  bulkRemoveSeats(input: {
    prefix?: string;
    from: number;
    to: number;
  }): { removed: number; deactivated: number; skippedOccupied: number } {
    if (input.to < input.from || input.to - input.from > 500) {
      throw new ValidationError('Invalid seat range (max 500 seats at once)');
    }
    const prefix = (input.prefix ?? '').trim();
    const today = todayLocalISO();

    return this.runInTransaction(() => {
      let removed = 0;
      let deactivated = 0;
      let skippedOccupied = 0;

      for (let i = input.from; i <= input.to; i++) {
        const seatNum = `${prefix}${i}`;
        const seat = this.db
          .prepare('SELECT id, is_active FROM seats WHERE seat_number = ?')
          .get(seatNum) as { id: number; is_active: number } | undefined;
        if (!seat || !seat.is_active) continue;

        const activeRef = this.db
          .prepare('SELECT COUNT(*) as cnt FROM memberships WHERE seat_id = ? AND cancelled = 0 AND end_date >= ?')
          .get(seat.id, today) as { cnt: number };
        if (activeRef.cnt > 0) {
          skippedOccupied++;
          continue;
        }

        const anyRef = this.db
          .prepare('SELECT COUNT(*) as cnt FROM memberships WHERE seat_id = ?')
          .get(seat.id) as { cnt: number };
        if (anyRef.cnt > 0) {
          this.db.prepare('UPDATE seats SET is_active = 0 WHERE id = ?').run(seat.id);
          deactivated++;
        } else {
          this.db.prepare('DELETE FROM seats WHERE id = ?').run(seat.id);
          removed++;
        }
      }

      return { removed, deactivated, skippedOccupied };
    });
  }

  updateSeat(
    id: number,
    input: Partial<{ seat_number: string; zone: string; is_active: boolean; notes: string }>,
  ): Seat {
    const current = this.getSeatById(id);
    try {
      this.db.prepare(`
        UPDATE seats SET seat_number = ?, zone = ?, is_active = ?, notes = ?
        WHERE id = ?
      `).run(
        (input.seat_number ?? current.seat_number).trim(),
        (input.zone ?? current.zone).trim() || 'General',
        (input.is_active ?? current.is_active) ? 1 : 0,
        input.notes ?? current.notes,
        id,
      );
      return this.getSeatById(id);
    } catch (err) {
      if (String(err).includes('UNIQUE')) {
        throw new ConflictError(`Seat number already exists`);
      }
      throw err;
    }
  }

  // ---------------- MEMBERSHIPS ----------------

  private mapMembershipRow(row: Record<string, unknown>, today: string): MembershipView {
    const totalFee = Number(row.total_fee);
    const discount = Number(row.discount);
    const amountPaid = Number(row.amount_paid);
    const netFee = Math.max(0, totalFee - discount);
    const balanceDue = Math.max(0, netFee - amountPaid);
    const cancelled = Boolean(row.cancelled);
    const startDate = String(row.start_date);
    const endDate = String(row.end_date);

    let paymentStatus: PaymentStatus = 'paid';
    if (balanceDue > 0) {
      paymentStatus = amountPaid > 0 ? 'partial' : 'unpaid';
    }

    let membershipStatus: MembershipStatus = 'active';
    if (cancelled) {
      membershipStatus = 'cancelled';
    } else if (today < startDate) {
      membershipStatus = 'upcoming';
    } else if (today > endDate) {
      membershipStatus = 'expired';
    }

    return {
      id: Number(row.id),
      student_id: Number(row.student_id),
      student_name: String(row.student_name),
      student_code: String(row.student_code),
      student_phone: String(row.student_phone),
      seat_id: Number(row.seat_id),
      seat_number: String(row.seat_number),
      seat_zone: String(row.seat_zone),
      shift_id: Number(row.shift_id),
      shift_name: String(row.shift_name),
      shift_color: String(row.shift_color),
      shift_start_minute: Number(row.shift_start_minute),
      shift_end_minute: Number(row.shift_end_minute),
      start_date: startDate,
      duration_months: Number(row.duration_months),
      end_date: endDate,
      total_fee: totalFee,
      discount,
      net_fee: netFee,
      amount_paid: amountPaid,
      balance_due: balanceDue,
      payment_status: paymentStatus,
      membership_status: membershipStatus,
      cancelled,
      renewed_from_id: row.renewed_from_id === null ? null : Number(row.renewed_from_id),
      notes: String(row.notes),
      created_at: String(row.created_at),
      days_until_expiry: diffDays(today, endDate),
    };
  }

  private membershipBaseSelect(): string {
    return `
      SELECT
        m.*,
        st.full_name AS student_name,
        st.student_code AS student_code,
        st.phone AS student_phone,
        se.seat_number AS seat_number,
        se.zone AS seat_zone,
        sh.name AS shift_name,
        sh.color AS shift_color,
        sh.start_minute AS shift_start_minute,
        sh.end_minute AS shift_end_minute
      FROM memberships m
      JOIN students st ON st.id = m.student_id
      JOIN seats se ON se.id = m.seat_id
      JOIN shifts sh ON sh.id = m.shift_id
    `;
  }

  getMembershipById(id: number, today = todayLocalISO()): MembershipView {
    const row = this.db
      .prepare(`${this.membershipBaseSelect()} WHERE m.id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError(`Membership #${id} not found`);
    return this.mapMembershipRow(row, today);
  }

  checkAvailability(input: {
    seat_id: number;
    shift_id: number;
    start_date: string;
    duration_months: number;
    exclude_membership_id?: number;
  }): AvailabilityResult {
    const shift = this.getShiftById(input.shift_id);
    const endDate = computeMembershipEndDate(input.start_date, input.duration_months);

    const rows = this.db
      .prepare(`${this.membershipBaseSelect()} WHERE m.seat_id = ? AND m.cancelled = 0`)
      .all(input.seat_id) as Array<Record<string, unknown>>;

    const conflicts: ConflictDetail[] = [];
    for (const row of rows) {
      const id = Number(row.id);
      if (input.exclude_membership_id && id === input.exclude_membership_id) continue;

      const otherStart = String(row.start_date);
      const otherEnd = String(row.end_date);
      if (!dateRangesOverlap(input.start_date, endDate, otherStart, otherEnd)) continue;

      const otherStartMin = Number(row.shift_start_minute);
      const otherEndMin = Number(row.shift_end_minute);
      if (!shiftTimesOverlap(shift.start_minute, shift.end_minute, otherStartMin, otherEndMin)) continue;

      conflicts.push({
        membershipId: id,
        studentName: String(row.student_name),
        studentCode: String(row.student_code),
        seatNumber: String(row.seat_number),
        shiftName: String(row.shift_name),
        startDate: otherStart,
        endDate: otherEnd,
      });
    }

    return { available: conflicts.length === 0, conflicts };
  }

  private generateNextStudentCode(): string {
    const row = this.db
      .prepare('SELECT student_code FROM students ORDER BY id DESC LIMIT 1')
      .get() as { student_code: string } | undefined;
    let next = 1;
    if (row?.student_code) {
      const m = /(\d+)$/.exec(row.student_code);
      if (m) next = Number(m[1]) + 1;
    }
    return `STU-${String(next).padStart(4, '0')}`;
  }

  private generateNextReceiptNumber(prefix: string, paidAtIso: string): string {
    const year = paidAtIso.slice(0, 4);
    const likePattern = `${prefix}-${year}-%`;
    const row = this.db
      .prepare('SELECT receipt_number FROM payments WHERE receipt_number LIKE ? ORDER BY id DESC LIMIT 1')
      .get(likePattern) as { receipt_number: string } | undefined;
    let next = 1;
    if (row?.receipt_number) {
      const m = /(\d+)$/.exec(row.receipt_number);
      if (m) next = Number(m[1]) + 1;
    }
    return `${prefix}-${year}-${String(next).padStart(4, '0')}`;
  }

  private resolveShiftIds(draft: MembershipDraftInput): number[] {
    const raw = draft.shift_ids && draft.shift_ids.length > 0
      ? draft.shift_ids
      : draft.shift_id
        ? [draft.shift_id]
        : [];
    const unique = [...new Set(raw)];
    if (unique.length === 0) {
      throw new ValidationError('At least one shift must be selected');
    }
    return unique;
  }

  private insertMembershipsInternal(
    studentId: number,
    draft: MembershipDraftInput,
    renewedFromId: number | null,
  ): { membershipIds: number[]; paymentIds: number[] } {
    this.getSeatById(draft.seat_id);
    const shiftIds = this.resolveShiftIds(draft);
    const selectedShifts = shiftIds.map((id) => this.getShiftById(id));

    // Check pairwise overlap between selected shifts
    for (let i = 0; i < selectedShifts.length; i++) {
      for (let j = i + 1; j < selectedShifts.length; j++) {
        const a = selectedShifts[i];
        const b = selectedShifts[j];
        if (shiftTimesOverlap(a.start_minute, a.end_minute, b.start_minute, b.end_minute)) {
          throw new ConflictError(`Selected shifts "${a.name}" and "${b.name}" overlap with each other`);
        }
      }
    }

    // Check seat availability for every selected shift
    for (const shift of selectedShifts) {
      const avail = this.checkAvailability({
        seat_id: draft.seat_id,
        shift_id: shift.id,
        start_date: draft.start_date,
        duration_months: draft.duration_months,
      });
      if (!avail.available) {
        const c = avail.conflicts[0];
        throw new ConflictError(
          `Seat ${c.seatNumber} (${shift.name}) conflicts with ${c.studentName} (${c.shiftName}, ${formatDisplayDate(c.startDate)} – ${formatDisplayDate(c.endDate)})`,
          avail.conflicts,
        );
      }
    }

    const endDate = computeMembershipEndDate(draft.start_date, draft.duration_months);
    const defaultFees = selectedShifts.map((s) => s.default_monthly_fee * draft.duration_months);
    const defaultSum = defaultFees.reduce((sum, f) => sum + f, 0);
    const totalFee = draft.total_fee ?? defaultSum;
    const discount = draft.discount ?? 0;
    if (discount > totalFee) {
      throw new ValidationError('Discount cannot exceed total fee');
    }
    const netFee = totalFee - discount;
    const initPay = draft.initial_payment;
    if (initPay && initPay.amount > 0 && initPay.amount > netFee) {
      throw new ValidationError(`Initial payment exceeds net fee of ${netFee / 100}`);
    }

    // Split total_fee and discount proportionally across selected shifts (remainder on last shift)
    const allocate = (amount: number): number[] => {
      if (selectedShifts.length === 1) return [amount];
      const out: number[] = [];
      let remaining = amount;
      for (let i = 0; i < selectedShifts.length; i++) {
        if (i === selectedShifts.length - 1) {
          out.push(remaining);
        } else {
          const share = defaultSum > 0
            ? Math.round((amount * defaultFees[i]) / defaultSum)
            : Math.round(amount / selectedShifts.length);
          const clamped = Math.min(remaining, Math.max(0, share));
          out.push(clamped);
          remaining -= clamped;
        }
      }
      return out;
    };

    const feeShares = allocate(totalFee);
    const discountShares = allocate(discount);

    const now = new Date().toISOString();
    const membershipIds: number[] = [];
    const paymentIds: number[] = [];

    for (let i = 0; i < selectedShifts.length; i++) {
      const res = this.db.prepare(`
        INSERT INTO memberships (
          student_id, seat_id, shift_id, start_date, duration_months, end_date,
          total_fee, discount, amount_paid, cancelled, renewed_from_id, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
      `).run(
        studentId,
        draft.seat_id,
        selectedShifts[i].id,
        draft.start_date,
        draft.duration_months,
        endDate,
        feeShares[i],
        discountShares[i],
        renewedFromId,
        draft.notes ?? '',
        now,
      );
      membershipIds.push(Number(res.lastInsertRowid));
    }

    // Allocate single checkout payment across the newly created shift memberships
    if (initPay && initPay.amount > 0) {
      let remainingPay = initPay.amount;
      for (let i = 0; i < membershipIds.length && remainingPay > 0; i++) {
        const shiftNet = Math.max(0, feeShares[i] - discountShares[i]);
        const payNow = Math.min(remainingPay, shiftNet);
        if (payNow > 0) {
          paymentIds.push(
            this.insertPaymentInternal(
              membershipIds[i],
              studentId,
              {
                amount: payNow,
                payment_method: initPay.payment_method,
                reference_note: initPay.reference_note,
              },
              now,
            ),
          );
          remainingPay -= payNow;
        }
      }
    }

    return { membershipIds, paymentIds };
  }

  private buildCombinedReceiptPayload(paymentIds: number[]): PhoneReceiptPayload {
    if (paymentIds.length === 1) {
      return this.buildReceiptPayload(paymentIds[0]);
    }
    const views = paymentIds.map((id) => this.getPaymentById(id));
    const first = views[0];
    const settings = this.getSettings();
    const shiftNames = [...new Set(views.map((v) => v.shift_name))].join(' + ');
    const receiptNumbers = views.map((v) => v.receipt_number).join(', ');
    const totalAmountPaid = views.reduce((sum, v) => sum + v.amount, 0);
    const totalMembershipPaid = views.reduce((sum, v) => sum + v.membership_amount_paid, 0);
    const totalNetFee = views.reduce((sum, v) => sum + v.net_fee, 0);
    const totalBalanceDue = views.reduce((sum, v) => sum + v.balance_due, 0);

    const renderedMessage = renderTemplate(settings.template_receipt, {
      centreName: settings.centre_name,
      name: first.student_name,
      studentCode: first.student_code,
      seat: first.seat_number,
      shift: shiftNames,
      startDate: formatDisplayDate(first.start_date),
      endDate: formatDisplayDate(first.end_date),
      durationMonths: first.duration_months,
      receiptNumber: receiptNumbers,
      amountPaid: formatMoney(totalAmountPaid, settings.currency_symbol),
      totalPaid: formatMoney(totalMembershipPaid, settings.currency_symbol),
      netFee: formatMoney(totalNetFee, settings.currency_symbol),
      balanceDue: formatMoney(totalBalanceDue, settings.currency_symbol),
      paymentMethod: PAYMENT_METHOD_LABELS[first.payment_method],
    });

    return {
      paymentId: first.id,
      receiptNumber: receiptNumbers,
      studentName: first.student_name,
      studentCode: first.student_code,
      phone: first.student_phone,
      seatNumber: first.seat_number,
      shiftName: shiftNames,
      startDate: first.start_date,
      endDate: first.end_date,
      durationMonths: first.duration_months,
      amountPaid: totalAmountPaid,
      totalPaid: totalMembershipPaid,
      netFee: totalNetFee,
      balanceDue: totalBalanceDue,
      paymentMethod: first.payment_method,
      renderedMessage,
      whatsappUrl: buildWhatsAppUrl(first.student_phone, renderedMessage, settings.country_code),
      smsUrl: buildSmsUrl(first.student_phone, renderedMessage),
      phoneValid: normalizePhone(first.student_phone, settings.country_code) !== null,
    };
  }

  private isTrackableDue(m: MembershipView, today: string): boolean {
    if (m.balance_due <= 0) return false;
    // Future/advance memberships: only track if active (not cancelled) and partially paid
    if (m.start_date > today) {
      return !m.cancelled && m.amount_paid > 0;
    }
    // Current or past memberships (even if student left mid-month / cancelled): track remaining balance
    return true;
  }

  private insertPaymentInternal(
    membershipId: number,
    studentId: number,
    input: InitialPaymentInput,
    paidAtIso: string,
  ): number {
    if (input.amount <= 0) {
      throw new ValidationError('Payment amount must be greater than zero');
    }
    const mRow = this.db
      .prepare('SELECT start_date, total_fee, discount, amount_paid, cancelled FROM memberships WHERE id = ?')
      .get(membershipId) as
      | { start_date: string; total_fee: number; discount: number; amount_paid: number; cancelled: number }
      | undefined;
    if (!mRow) throw new NotFoundError(`Membership #${membershipId} not found`);
    const today = todayLocalISO();
    if (mRow.cancelled && mRow.start_date > today) {
      throw new ValidationError('Cannot record payment on a cancelled future membership');
    }

    const netFee = Math.max(0, mRow.total_fee - mRow.discount);
    const balanceDue = Math.max(0, netFee - mRow.amount_paid);
    if (input.amount > balanceDue) {
      const settings = this.getSettings();
      throw new ValidationError(
        `Payment exceeds remaining balance of ${formatMoney(balanceDue, settings.currency_symbol)}`,
        { balance_due: balanceDue },
      );
    }

    const settings = this.getSettings();
    const receiptNumber = this.generateNextReceiptNumber(settings.receipt_prefix, paidAtIso);
    const res = this.db.prepare(`
      INSERT INTO payments (
        receipt_number, membership_id, student_id, amount, payment_method, reference_note, paid_at, is_voided, void_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '')
    `).run(
      receiptNumber,
      membershipId,
      studentId,
      input.amount,
      input.payment_method,
      (input.reference_note ?? '').trim(),
      paidAtIso,
    );
    this.db.prepare('UPDATE memberships SET amount_paid = amount_paid + ? WHERE id = ?').run(input.amount, membershipId);
    return Number(res.lastInsertRowid);
  }

  // ---------------- STUDENTS ----------------

  private mapStudent(row: Record<string, unknown>): Student {
    return {
      id: Number(row.id),
      student_code: String(row.student_code),
      full_name: String(row.full_name),
      phone: String(row.phone),
      email: String(row.email),
      address: String(row.address),
      id_proof_note: String(row.id_proof_note),
      status: String(row.status) as StudentStatus,
      joined_at: String(row.joined_at),
      notes: String(row.notes),
      created_at: String(row.created_at),
    };
  }

  createStudentWithAdmission(input: CreateStudentInput): {
    student: Student;
    membership: MembershipView | null;
    payment: PaymentView | null;
    receiptPayload: PhoneReceiptPayload | null;
  } {
    return this.runInTransaction(() => {
      const now = new Date().toISOString();
      const joinedAt = input.joined_at ?? todayLocalISO();
      const code = this.generateNextStudentCode();
      const res = this.db.prepare(`
        INSERT INTO students (student_code, full_name, phone, email, address, id_proof_note, status, joined_at, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
      `).run(
        code,
        input.full_name.trim(),
        input.phone.trim(),
        (input.email ?? '').trim(),
        (input.address ?? '').trim(),
        (input.id_proof_note ?? '').trim(),
        joinedAt,
        (input.notes ?? '').trim(),
        now,
      );
      const studentId = Number(res.lastInsertRowid);
      const student = this.mapStudent(
        this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId) as Record<string, unknown>,
      );

      let membership: MembershipView | null = null;
      let payment: PaymentView | null = null;
      let receiptPayload: PhoneReceiptPayload | null = null;

      if (input.membership) {
        const created = this.insertMembershipsInternal(studentId, input.membership, null);
        membership = this.getMembershipById(created.membershipIds[0]);
        if (created.paymentIds.length > 0) {
          payment = this.getPaymentById(created.paymentIds[0]);
          receiptPayload = this.buildCombinedReceiptPayload(created.paymentIds);
        }
      }

      return { student, membership, payment, receiptPayload };
    });
  }

  private pickCurrentMembership(memberships: MembershipView[]): MembershipView | null {
    const nonCancelled = memberships.filter((m) => !m.cancelled);
    if (nonCancelled.length === 0) return null;
    const active = nonCancelled.find((m) => m.membership_status === 'active');
    if (active) return active;
    const upcoming = nonCancelled
      .filter((m) => m.membership_status === 'upcoming')
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    if (upcoming) return upcoming;
    return nonCancelled.sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
  }

  private pickLatestMembership(memberships: MembershipView[]): MembershipView | null {
    const nonCancelled = memberships.filter((m) => !m.cancelled);
    if (nonCancelled.length === 0) return null;
    return nonCancelled.sort((a, b) => b.end_date.localeCompare(a.end_date) || b.id - a.id)[0];
  }

  listStudents(query?: string, status?: string, today = todayLocalISO()): StudentSummary[] {
    const studentRows = this.db
      .prepare('SELECT * FROM students ORDER BY id DESC')
      .all() as Array<Record<string, unknown>>;
    const allMemberships = (this.db
      .prepare(`${this.membershipBaseSelect()} ORDER BY m.end_date DESC, m.id DESC`)
      .all() as Array<Record<string, unknown>>).map((r) => this.mapMembershipRow(r, today));

    const byStudent = new Map<number, MembershipView[]>();
    for (const m of allMemberships) {
      const list = byStudent.get(m.student_id) ?? [];
      list.push(m);
      byStudent.set(m.student_id, list);
    }

    const q = (query ?? '').trim().toLowerCase();
    return studentRows
      .map((row) => {
        const student = this.mapStudent(row);
        const mList = byStudent.get(student.id) ?? [];
        const current = this.pickCurrentMembership(mList);
        const latest = this.pickLatestMembership(mList);
        const totalBalanceDue = mList
          .filter((m) => this.isTrackableDue(m, today))
          .reduce((sum, m) => sum + m.balance_due, 0);
        const activeShifts = [...new Set(
          mList
            .filter((m) => !m.cancelled && (m.membership_status === 'active' || m.membership_status === 'upcoming'))
            .map((m) => m.shift_name),
        )];
        const fallbackShifts = activeShifts.length > 0 ? activeShifts : current ? [current.shift_name] : [];
        return {
          ...student,
          current_membership: current,
          latest_membership: latest,
          paid_until: latest?.end_date ?? null,
          active_shift_names: fallbackShifts,
          total_balance_due: totalBalanceDue,
        };
      })
      .filter((s) => {
        if (status && status !== 'all' && s.status !== status) return false;
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q) ||
          (s.current_membership?.seat_number.toLowerCase().includes(q) ?? false) ||
          (s.current_membership?.shift_name.toLowerCase().includes(q) ?? false)
        );
      });
  }

  getStudentDetail(id: number, today = todayLocalISO()): StudentDetailResponse {
    const row = this.db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError(`Student #${id} not found`);
    const student = this.mapStudent(row);

    const memberships = (this.db
      .prepare(`${this.membershipBaseSelect()} WHERE m.student_id = ? ORDER BY m.start_date DESC, m.id DESC`)
      .all(id) as Array<Record<string, unknown>>).map((r) => this.mapMembershipRow(r, today));

    const payments = this.listPayments({ student_id: id, includeVoided: true });
    const totalBalanceDue = memberships
      .filter((m) => this.isTrackableDue(m, today))
      .reduce((sum, m) => sum + m.balance_due, 0);

    const latest = this.pickLatestMembership(memberships);
    const current = this.pickCurrentMembership(memberships);
    const activeShifts = [...new Set(
      memberships
        .filter((m) => !m.cancelled && (m.membership_status === 'active' || m.membership_status === 'upcoming'))
        .map((m) => m.shift_name),
    )];
    return {
      student,
      current_membership: current,
      latest_membership: latest,
      paid_until: latest?.end_date ?? null,
      active_shift_names: activeShifts.length > 0 ? activeShifts : current ? [current.shift_name] : [],
      memberships,
      payments,
      total_balance_due: totalBalanceDue,
    };
  }

  updateStudent(
    id: number,
    input: Partial<{
      full_name: string;
      phone: string;
      email: string;
      address: string;
      id_proof_note: string;
      status: StudentStatus;
      notes: string;
    }>,
  ): Student {
    const row = this.db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError(`Student #${id} not found`);
    const cur = this.mapStudent(row);

    this.db.prepare(`
      UPDATE students SET full_name = ?, phone = ?, email = ?, address = ?, id_proof_note = ?, status = ?, notes = ?
      WHERE id = ?
    `).run(
      (input.full_name ?? cur.full_name).trim(),
      (input.phone ?? cur.phone).trim(),
      (input.email ?? cur.email).trim(),
      (input.address ?? cur.address).trim(),
      (input.id_proof_note ?? cur.id_proof_note).trim(),
      input.status ?? cur.status,
      (input.notes ?? cur.notes).trim(),
      id,
    );

    return this.mapStudent(
      this.db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, unknown>,
    );
  }

  deleteStudent(id: number): { deleted: boolean; membershipsDeleted: number; paymentsDeleted: number } {
    return this.runInTransaction(() => {
      const existing = this.db.prepare('SELECT id FROM students WHERE id = ?').get(id);
      if (!existing) throw new NotFoundError(`Student #${id} not found`);

      const pRes = this.db.prepare('DELETE FROM payments WHERE student_id = ?').run(id);
      this.db.prepare('UPDATE memberships SET renewed_from_id = NULL WHERE student_id = ?').run(id);
      const mRes = this.db.prepare('DELETE FROM memberships WHERE student_id = ?').run(id);
      this.db.prepare('DELETE FROM students WHERE id = ?').run(id);

      return {
        deleted: true,
        membershipsDeleted: Number(mRes.changes),
        paymentsDeleted: Number(pRes.changes),
      };
    });
  }

  // ---------------- RENEW & CANCEL ----------------

  renewMembership(input: RenewMembershipInput): {
    membership: MembershipView;
    payment: PaymentView | null;
    receiptPayload: PhoneReceiptPayload | null;
  } {
    return this.runInTransaction(() => {
      const sRow = this.db.prepare('SELECT id FROM students WHERE id = ?').get(input.student_id);
      if (!sRow) throw new NotFoundError(`Student #${input.student_id} not found`);

      const created = this.insertMembershipsInternal(input.student_id, input, input.renewed_from_id ?? null);
      const membership = this.getMembershipById(created.membershipIds[0]);
      let payment: PaymentView | null = null;
      let receiptPayload: PhoneReceiptPayload | null = null;
      if (created.paymentIds.length > 0) {
        payment = this.getPaymentById(created.paymentIds[0]);
        receiptPayload = this.buildCombinedReceiptPayload(created.paymentIds);
      }
      return { membership, payment, receiptPayload };
    });
  }

  cancelMembership(id: number): MembershipView {
    this.getMembershipById(id);
    this.db.prepare('UPDATE memberships SET cancelled = 1 WHERE id = ?').run(id);
    return this.getMembershipById(id);
  }

  // ---------------- PAYMENTS ----------------

  private mapPaymentRow(row: Record<string, unknown>): PaymentView {
    const netFee = Math.max(0, Number(row.total_fee) - Number(row.discount));
    const membershipPaid = Number(row.membership_amount_paid);
    return {
      id: Number(row.id),
      receipt_number: String(row.receipt_number),
      membership_id: Number(row.membership_id),
      student_id: Number(row.student_id),
      student_name: String(row.student_name),
      student_code: String(row.student_code),
      student_phone: String(row.student_phone),
      seat_number: String(row.seat_number),
      shift_name: String(row.shift_name),
      start_date: String(row.start_date),
      end_date: String(row.end_date),
      duration_months: Number(row.duration_months),
      net_fee: netFee,
      membership_amount_paid: membershipPaid,
      balance_due: Math.max(0, netFee - membershipPaid),
      amount: Number(row.amount),
      payment_method: String(row.payment_method) as PaymentMethod,
      reference_note: String(row.reference_note),
      paid_at: String(row.paid_at),
      is_voided: Boolean(row.is_voided),
      void_reason: String(row.void_reason),
      voided_at: row.voided_at ? String(row.voided_at) : null,
    };
  }

  private paymentBaseSelect(): string {
    return `
      SELECT
        p.*,
        st.full_name AS student_name,
        st.student_code AS student_code,
        st.phone AS student_phone,
        se.seat_number AS seat_number,
        sh.name AS shift_name,
        m.start_date AS start_date,
        m.end_date AS end_date,
        m.duration_months AS duration_months,
        m.total_fee AS total_fee,
        m.discount AS discount,
        m.amount_paid AS membership_amount_paid
      FROM payments p
      JOIN memberships m ON m.id = p.membership_id
      JOIN students st ON st.id = p.student_id
      JOIN seats se ON se.id = m.seat_id
      JOIN shifts sh ON sh.id = m.shift_id
    `;
  }

  getPaymentById(id: number): PaymentView {
    const row = this.db
      .prepare(`${this.paymentBaseSelect()} WHERE p.id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundError(`Payment #${id} not found`);
    return this.mapPaymentRow(row);
  }

  recordPayment(input: RecordPaymentInput): {
    payment: PaymentView;
    membership: MembershipView;
    receiptPayload: PhoneReceiptPayload;
  } {
    return this.runInTransaction(() => {
      const mRow = this.db
        .prepare('SELECT student_id FROM memberships WHERE id = ?')
        .get(input.membership_id) as { student_id: number } | undefined;
      if (!mRow) throw new NotFoundError(`Membership #${input.membership_id} not found`);

      const paidAt = input.paid_at ?? new Date().toISOString();
      const paymentId = this.insertPaymentInternal(
        input.membership_id,
        mRow.student_id,
        {
          amount: input.amount,
          payment_method: input.payment_method,
          reference_note: input.reference_note,
        },
        paidAt,
      );

      return {
        payment: this.getPaymentById(paymentId),
        membership: this.getMembershipById(input.membership_id),
        receiptPayload: this.buildReceiptPayload(paymentId),
      };
    });
  }

  voidPayment(id: number, reason: string): { payment: PaymentView; membership: MembershipView } {
    return this.runInTransaction(() => {
      const pRow = this.db
        .prepare('SELECT id, membership_id, amount, is_voided FROM payments WHERE id = ?')
        .get(id) as { id: number; membership_id: number; amount: number; is_voided: number } | undefined;
      if (!pRow) throw new NotFoundError(`Payment #${id} not found`);
      if (pRow.is_voided) throw new ValidationError('Payment is already voided');

      const now = new Date().toISOString();
      this.db.prepare('UPDATE payments SET is_voided = 1, void_reason = ?, voided_at = ? WHERE id = ?').run(
        reason.trim(),
        now,
        id,
      );
      this.db.prepare('UPDATE memberships SET amount_paid = MAX(0, amount_paid - ?) WHERE id = ?').run(
        pRow.amount,
        pRow.membership_id,
      );

      return {
        payment: this.getPaymentById(id),
        membership: this.getMembershipById(pRow.membership_id),
      };
    });
  }

  listPayments(filters: {
    from?: string;
    to?: string;
    method?: string;
    includeVoided?: boolean;
    student_id?: number;
  } = {}): PaymentView[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (!filters.includeVoided) {
      clauses.push('p.is_voided = 0');
    }
    if (filters.student_id) {
      clauses.push('p.student_id = ?');
      params.push(filters.student_id);
    }
    if (filters.method && filters.method !== 'all') {
      clauses.push('p.payment_method = ?');
      params.push(filters.method);
    }
    if (filters.from) {
      clauses.push('substr(p.paid_at, 1, 10) >= ?');
      params.push(filters.from);
    }
    if (filters.to) {
      clauses.push('substr(p.paid_at, 1, 10) <= ?');
      params.push(filters.to);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`${this.paymentBaseSelect()} ${where} ORDER BY p.paid_at DESC, p.id DESC`)
      .all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapPaymentRow(r));
  }

  buildReceiptPayload(paymentId: number): PhoneReceiptPayload {
    const p = this.getPaymentById(paymentId);
    const settings = this.getSettings();
    const renderedMessage = renderTemplate(settings.template_receipt, {
      centreName: settings.centre_name,
      name: p.student_name,
      studentCode: p.student_code,
      seat: p.seat_number,
      shift: p.shift_name,
      startDate: formatDisplayDate(p.start_date),
      endDate: formatDisplayDate(p.end_date),
      durationMonths: p.duration_months,
      receiptNumber: p.receipt_number,
      amountPaid: formatMoney(p.amount, settings.currency_symbol),
      totalPaid: formatMoney(p.membership_amount_paid, settings.currency_symbol),
      netFee: formatMoney(p.net_fee, settings.currency_symbol),
      balanceDue: formatMoney(p.balance_due, settings.currency_symbol),
      paymentMethod: PAYMENT_METHOD_LABELS[p.payment_method],
    });

    const whatsappUrl = buildWhatsAppUrl(p.student_phone, renderedMessage, settings.country_code);
    const smsUrl = buildSmsUrl(p.student_phone, renderedMessage);

    return {
      paymentId: p.id,
      receiptNumber: p.receipt_number,
      studentName: p.student_name,
      studentCode: p.student_code,
      phone: p.student_phone,
      seatNumber: p.seat_number,
      shiftName: p.shift_name,
      startDate: p.start_date,
      endDate: p.end_date,
      durationMonths: p.duration_months,
      amountPaid: p.amount,
      totalPaid: p.membership_amount_paid,
      netFee: p.net_fee,
      balanceDue: p.balance_due,
      paymentMethod: p.payment_method,
      renderedMessage,
      whatsappUrl,
      smsUrl,
      phoneValid: normalizePhone(p.student_phone, settings.country_code) !== null,
    };
  }

  listPendingDues(today = todayLocalISO()): MembershipView[] {
    const rows = this.db
      .prepare(`${this.membershipBaseSelect()} ORDER BY m.end_date ASC, m.id ASC`)
      .all() as Array<Record<string, unknown>>;
    return rows
      .map((r) => this.mapMembershipRow(r, today))
      .filter((m) => this.isTrackableDue(m, today));
  }

  // ---------------- SEAT MATRIX ----------------

  getSeatMatrix(date = todayLocalISO()): SeatMatrixResponse {
    const settings = this.getSettings();
    const shifts = this.listShifts(false);
    const seats = this.listSeats(false);

    const memberships = (this.db
      .prepare(`${this.membershipBaseSelect()} WHERE m.cancelled = 0`)
      .all() as Array<Record<string, unknown>>).map((r) => this.mapMembershipRow(r, date));

    const bySeat = new Map<number, MembershipView[]>();
    for (const m of memberships) {
      const list = bySeat.get(m.seat_id) ?? [];
      list.push(m);
      bySeat.set(m.seat_id, list);
    }

    const rows = seats.map((seat) => {
      const seatMemberships = bySeat.get(seat.id) ?? [];
      const activeOnDate = seatMemberships.filter((m) => m.start_date <= date && date <= m.end_date);

      const slots: SeatMatrixSlot[] = shifts.map((shift) => {
        const direct = activeOnDate.find((m) => m.shift_id === shift.id) ?? null;
        if (direct) {
          const status = direct.days_until_expiry <= settings.expiring_soon_days
            ? 'expiring_soon'
            : 'occupied';
          return {
            shift_id: shift.id,
            shift_name: shift.name,
            shift_color: shift.color,
            start_minute: shift.start_minute,
            end_minute: shift.end_minute,
            default_monthly_fee: shift.default_monthly_fee,
            status,
            membership: direct,
            conflict_membership: null,
          };
        }

        const overlapping = activeOnDate.find((m) =>
          shiftTimesOverlap(shift.start_minute, shift.end_minute, m.shift_start_minute, m.shift_end_minute),
        ) ?? null;

        if (overlapping) {
          return {
            shift_id: shift.id,
            shift_name: shift.name,
            shift_color: shift.color,
            start_minute: shift.start_minute,
            end_minute: shift.end_minute,
            default_monthly_fee: shift.default_monthly_fee,
            status: 'occupied',
            membership: null,
            conflict_membership: overlapping,
          };
        }

        // Check if most recent membership on this seat+shift is overdue (no newer membership)
        const latestExpired = seatMemberships
          .filter((m) => m.shift_id === shift.id && m.end_date < date)
          .sort((a, b) => b.end_date.localeCompare(a.end_date))[0] ?? null;

        if (latestExpired) {
          const hasNewerForStudent = memberships.some(
            (m) => m.student_id === latestExpired.student_id && m.end_date >= date,
          );
          if (!hasNewerForStudent && Math.abs(latestExpired.days_until_expiry) <= 30) {
            return {
              shift_id: shift.id,
              shift_name: shift.name,
              shift_color: shift.color,
              start_minute: shift.start_minute,
              end_minute: shift.end_minute,
              default_monthly_fee: shift.default_monthly_fee,
              status: 'overdue',
              membership: latestExpired,
              conflict_membership: null,
            };
          }
        }

        return {
          shift_id: shift.id,
          shift_name: shift.name,
          shift_color: shift.color,
          start_minute: shift.start_minute,
          end_minute: shift.end_minute,
          default_monthly_fee: shift.default_monthly_fee,
          status: 'available',
          membership: null,
          conflict_membership: null,
        };
      });

      return { seat, slots };
    });

    return { date, shifts, rows };
  }

  // ---------------- DASHBOARD ----------------

  getDashboard(today = todayLocalISO()): DashboardResponse {
    const settings = this.getSettings();
    const monthPrefix = today.slice(0, 7);

    const activePayments = this.listPayments({ includeVoided: false });
    const collectedToday = activePayments
      .filter((p) => p.paid_at.slice(0, 10) === today)
      .reduce((sum, p) => sum + p.amount, 0);
    const collectedThisMonth = activePayments
      .filter((p) => p.paid_at.slice(0, 7) === monthPrefix)
      .reduce((sum, p) => sum + p.amount, 0);

    const allMemberships = (this.db
      .prepare(`${this.membershipBaseSelect()} WHERE m.cancelled = 0 ORDER BY m.end_date ASC`)
      .all() as Array<Record<string, unknown>>).map((r) => this.mapMembershipRow(r, today));

    const activeNow = allMemberships.filter((m) => m.membership_status === 'active');
    const activeStudentIds = new Set(activeNow.map((m) => m.student_id));
    const totalSeats = this.listSeats(false).length;

    const expiringSoon = activeNow
      .filter((m) => m.days_until_expiry >= 0 && m.days_until_expiry <= settings.expiring_soon_days)
      .filter((m) => !allMemberships.some((other) => other.student_id === m.student_id && other.start_date > m.end_date))
      .sort((a, b) => a.end_date.localeCompare(b.end_date));

    // Overdue = latest expired membership per student with no active/upcoming replacement
    const latestByStudent = new Map<number, MembershipView>();
    for (const m of allMemberships) {
      const prev = latestByStudent.get(m.student_id);
      if (!prev || m.end_date > prev.end_date) {
        latestByStudent.set(m.student_id, m);
      }
    }
    const overdue = [...latestByStudent.values()]
      .filter((m) => m.membership_status === 'expired')
      .sort((a, b) => b.end_date.localeCompare(a.end_date));

    const pendingDues = this.listPendingDues(today);
    const totalPendingDues = pendingDues.reduce((sum, m) => sum + m.balance_due, 0);

    return {
      today,
      collected_today: collectedToday,
      collected_this_month: collectedThisMonth,
      active_members: activeStudentIds.size,
      total_seats: totalSeats,
      occupied_seat_slots: activeNow.length,
      total_pending_dues: totalPendingDues,
      expiring_soon: expiringSoon,
      overdue,
      pending_dues: pendingDues,
      recent_payments: activePayments.slice(0, 8),
    };
  }
}

export { defaultRenewalStartDate };
