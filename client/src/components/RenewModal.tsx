import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CalendarCheck, Check } from 'lucide-react';
import type {
  MembershipView,
  PaymentMethod,
  PhoneReceiptPayload,
  Seat,
  Settings,
  Shift,
} from '../../../shared/types';
import {
  computeMembershipEndDate,
  defaultRenewalStartDate,
  formatDisplayDate,
  todayLocalISO,
} from '../../../shared/dates';
import { formatMoney, fromMinorUnits, toMinorUnits } from '../../../shared/money';
import { minutesToTimeLabel, shiftTimesOverlap } from '../../../shared/overlaps';
import { api } from '../api';
import { Modal } from './Modal';

interface RenewModalProps {
  open: boolean;
  onClose: () => void;
  studentId: number | null;
  studentName: string;
  latestMembership: MembershipView | null;
  seats: Seat[];
  shifts: Shift[];
  settings: Settings | null;
  onSuccess: (receipt: PhoneReceiptPayload | null) => void;
}

const DURATION_PRESETS = [1, 3, 6, 12];

export function RenewModal({
  open,
  onClose,
  studentId,
  studentName,
  latestMembership,
  seats,
  shifts,
  settings,
  onSuccess,
}: RenewModalProps) {
  const currency = settings?.currency_symbol ?? '₹';
  const today = todayLocalISO();

  const [seatId, setSeatId] = useState<number>(0);
  const [selectedShiftIds, setSelectedShiftIds] = useState<number[]>([]);
  const [startDate, setStartDate] = useState(today);
  const [durationMonths, setDurationMonths] = useState<number>(1);
  const [totalFeeMajor, setTotalFeeMajor] = useState<string>('0');
  const [discountMajor, setDiscountMajor] = useState<string>('0');
  const [paymentMode, setPaymentMode] = useState<'full' | 'partial' | 'unpaid'>('full');
  const [paidMajor, setPaidMajor] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [referenceNote, setReferenceNote] = useState('');
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const calcFeeMajor = (shiftIds: number[], months: number): number => {
    const sumMinor = shiftIds.reduce((sum, id) => {
      const sh = shifts.find((s) => s.id === id);
      return sum + (sh ? sh.default_monthly_fee : 0);
    }, 0);
    return fromMinorUnits(sumMinor * months);
  };

  useEffect(() => {
    if (!open) return;
    const defaultSeat = latestMembership?.seat_id ?? seats[0]?.id ?? 0;
    const defaultShift = latestMembership?.shift_id ?? shifts[0]?.id ?? 0;
    const initialIds = defaultShift ? [defaultShift] : [];
    const defaultStart = defaultRenewalStartDate(latestMembership?.end_date ?? null, today);
    const feeMajor = calcFeeMajor(initialIds, 1);

    setSeatId(defaultSeat);
    setSelectedShiftIds(initialIds);
    setStartDate(defaultStart);
    setDurationMonths(1);
    setTotalFeeMajor(String(feeMajor));
    setDiscountMajor('0');
    setPaymentMode('full');
    setPaidMajor(String(feeMajor));
    setPaymentMethod('upi');
    setReferenceNote('');
    setConflictMsg(null);
    setError(null);
  }, [open, latestMembership, seats, shifts, today]);

  const applySelection = (nextShiftIds: number[], nextMonths: number) => {
    const m = Math.max(1, Math.min(60, nextMonths || 1));
    const suggested = calcFeeMajor(nextShiftIds, m);
    setSelectedShiftIds(nextShiftIds);
    setDurationMonths(m);
    setTotalFeeMajor(String(suggested));
    const disc = Number(discountMajor) || 0;
    if (paymentMode === 'full') {
      setPaidMajor(String(Math.max(0, suggested - disc)));
    }
  };

  const overlapsSelected = (shift: Shift): string | null => {
    for (const id of selectedShiftIds) {
      if (id === shift.id) continue;
      const other = shifts.find((s) => s.id === id);
      if (other && shiftTimesOverlap(shift.start_minute, shift.end_minute, other.start_minute, other.end_minute)) {
        return other.name;
      }
    }
    return null;
  };

  const toggleShift = (shift: Shift) => {
    if (selectedShiftIds.includes(shift.id)) {
      setError(null);
      applySelection(
        selectedShiftIds.filter((id) => id !== shift.id),
        durationMonths,
      );
      return;
    }
    const conflictName = overlapsSelected(shift);
    if (conflictName) {
      setError(`"${shift.name}" overlaps with "${conflictName}". Uncheck "${conflictName}" first.`);
      return;
    }
    setError(null);
    applySelection([...selectedShiftIds, shift.id], durationMonths);
  };

  const endDate = useMemo(() => {
    try {
      return computeMembershipEndDate(startDate, Math.max(1, durationMonths || 1));
    } catch {
      return '';
    }
  }, [startDate, durationMonths]);

  const netFeeMinor = Math.max(0, toMinorUnits(totalFeeMajor) - toMinorUnits(discountMajor));

  useEffect(() => {
    if (!open || !seatId || selectedShiftIds.length === 0 || !startDate || durationMonths < 1) {
      setConflictMsg(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const checks = await Promise.all(
          selectedShiftIds.map((shiftId) =>
            api.checkAvailability({
              seat_id: seatId,
              shift_id: shiftId,
              start_date: startDate,
              duration_months: durationMonths,
            }),
          ),
        );
        if (!cancelled) {
          const c = checks.find((x) => !x.available && x.conflicts[0])?.conflicts[0];
          if (c) {
            setConflictMsg(
              `Conflict with ${c.studentName} (${c.shiftName}, ${formatDisplayDate(c.startDate)} – ${formatDisplayDate(c.endDate)})`,
            );
          } else {
            setConflictMsg(null);
          }
        }
      } catch {
        // Ignore transient check errors
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, seatId, selectedShiftIds, startDate, durationMonths]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!studentId || selectedShiftIds.length === 0) return;
    setError(null);
    setSaving(true);
    try {
      const totalFee = toMinorUnits(totalFeeMajor);
      const discount = toMinorUnits(discountMajor);
      const amount =
        paymentMode === 'unpaid'
          ? 0
          : paymentMode === 'full'
            ? Math.max(0, totalFee - discount)
            : toMinorUnits(paidMajor);

      const res = await api.renewMembership({
        student_id: studentId,
        renewed_from_id: latestMembership?.id ?? null,
        seat_id: seatId,
        shift_ids: selectedShiftIds,
        start_date: startDate,
        duration_months: Math.max(1, Math.min(60, durationMonths)),
        total_fee: totalFee,
        discount,
        initial_payment:
          amount > 0
            ? { amount, payment_method: paymentMethod, reference_note: referenceNote }
            : undefined,
      });
      onSuccess(res.receiptPayload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to renew membership');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Renew Membership — ${studentName}`}
      subtitle="Select 1 or more non-overlapping shifts and number of months with combined checkout."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-stone-600">Seat</label>
          <select
            value={seatId}
            onChange={(e) => setSeatId(Number(e.target.value))}
            required
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          >
            {seats.map((s) => (
              <option key={s.id} value={s.id}>
                Seat {s.seat_number} ({s.zone})
              </option>
            ))}
          </select>
        </div>

        {/* Multi-Shift Picker */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-stone-600">
              Select Shifts (pick 1 or more non-overlapping)
            </label>
            <span className="text-xs font-semibold text-teal-700">
              {selectedShiftIds.length} selected
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {shifts.map((sh) => {
              const isSelected = selectedShiftIds.includes(sh.id);
              const blockedBy = !isSelected ? overlapsSelected(sh) : null;
              return (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => toggleShift(sh)}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-500/30'
                      : blockedBy
                        ? 'border-stone-200 bg-stone-50 text-stone-400 opacity-70 hover:bg-stone-100'
                        : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: sh.color }}
                      />
                      {sh.name}
                    </div>
                    <div className="mt-0.5 text-[11px] opacity-80">
                      {minutesToTimeLabel(sh.start_minute)}–{minutesToTimeLabel(sh.end_minute)} •{' '}
                      {formatMoney(sh.default_monthly_fee, currency)}/mo
                    </div>
                  </div>
                  {isSelected ? (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  ) : blockedBy ? (
                    <span className="text-[10px] font-medium text-stone-400">Overlaps</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-stone-600">
            Renewal Duration (Months)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {DURATION_PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => applySelection(selectedShiftIds, m)}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold border transition ${
                  durationMonths === m
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                {m} {m === 1 ? 'Month' : 'Months'}
              </button>
            ))}
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-stone-500">Custom:</span>
              <input
                type="number"
                min={1}
                max={60}
                value={durationMonths}
                onChange={(e) => applySelection(selectedShiftIds, Number(e.target.value))}
                className="w-20 rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm font-semibold focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2">
            <CalendarCheck className="h-5 w-5 text-teal-700 shrink-0" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-700">
                New Expiry Date
              </div>
              <div className="text-sm font-bold text-teal-950">
                {endDate ? formatDisplayDate(endDate) : '—'}
              </div>
            </div>
          </div>
        </div>

        {conflictMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{conflictMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Combined Fee ({currency})</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={totalFeeMajor}
              onChange={(e) => {
                setTotalFeeMajor(e.target.value);
                if (paymentMode === 'full') {
                  const net = Math.max(0, (Number(e.target.value) || 0) - (Number(discountMajor) || 0));
                  setPaidMajor(String(net));
                }
              }}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Discount ({currency})</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={discountMajor}
              onChange={(e) => {
                setDiscountMajor(e.target.value);
                if (paymentMode === 'full') {
                  const net = Math.max(0, (Number(totalFeeMajor) || 0) - (Number(e.target.value) || 0));
                  setPaidMajor(String(net));
                }
              }}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Net Payable</label>
            <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-bold tabular-nums text-stone-900">
              {formatMoney(netFeeMinor, currency)}
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
          <div className="flex gap-2">
            {(['full', 'partial', 'unpaid'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setPaymentMode(mode);
                  if (mode === 'full') setPaidMajor(String(fromMinorUnits(netFeeMinor)));
                  if (mode === 'unpaid') setPaidMajor('0');
                }}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                  paymentMode === mode
                    ? 'border-[#112e32] bg-[#112e32] text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                }`}
              >
                {mode === 'full' ? 'Full Payment' : mode === 'partial' ? 'Partial Payment' : 'Pay Later'}
              </button>
            ))}
          </div>

          {paymentMode !== 'unpaid' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Amount Now ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={paymentMode === 'full'}
                  value={paymentMode === 'full' ? String(fromMinorUnits(netFeeMinor)) : paidMajor}
                  onChange={(e) => setPaidMajor(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold disabled:bg-stone-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600">Ref / Note</label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={referenceNote}
                  onChange={(e) => setReferenceNote(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || Boolean(conflictMsg) || selectedShiftIds.length === 0}
            className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-stone-300"
          >
            {saving ? 'Renewing…' : paymentMode === 'unpaid' ? 'Save Renewal' : 'Renew & Record Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
