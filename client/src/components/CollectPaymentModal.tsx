import { useEffect, useState, type FormEvent } from 'react';
import type { MembershipView, PaymentMethod, PhoneReceiptPayload, Settings } from '../../../shared/types';
import { formatDisplayDate } from '../../../shared/dates';
import { formatMoney, fromMinorUnits, toMinorUnits } from '../../../shared/money';
import { api } from '../api';
import { Modal } from './Modal';

interface CollectPaymentModalProps {
  open: boolean;
  onClose: () => void;
  membership: MembershipView | null;
  settings: Settings | null;
  onSuccess: (receipt: PhoneReceiptPayload) => void;
}

export function CollectPaymentModal({
  open,
  onClose,
  membership,
  settings,
  onSuccess,
}: CollectPaymentModalProps) {
  const currency = settings?.currency_symbol ?? '₹';
  const [amountMajor, setAmountMajor] = useState('0');
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [referenceNote, setReferenceNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && membership) {
      setAmountMajor(String(fromMinorUnits(membership.balance_due)));
      setMethod('upi');
      setReferenceNote('');
      setError(null);
    }
  }, [open, membership]);

  if (!membership) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const amount = toMinorUnits(amountMajor);
      const res = await api.recordPayment({
        membership_id: membership.id,
        amount,
        payment_method: method,
        reference_note: referenceNote,
      });
      onSuccess(res.receiptPayload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Collect Balance Payment"
      subtitle={`${membership.student_name} • Seat ${membership.seat_number} (${membership.shift_name})`}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <div>
            <div className="text-xs text-slate-500">Balance Due</div>
            <div className="text-lg font-bold text-amber-700">
              {formatMoney(membership.balance_due, currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Expiry Date</div>
            <div className="text-base font-bold text-slate-900">
              {formatDisplayDate(membership.end_date)}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-medium text-slate-600">Amount ({currency})</label>
            <button
              type="button"
              onClick={() => setAmountMajor(String(fromMinorUnits(membership.balance_due)))}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Pay full balance
            </button>
          </div>
          <input
            type="number"
            min="0.01"
            step="0.01"
            max={fromMinorUnits(membership.balance_due)}
            value={amountMajor}
            onChange={(e) => setAmountMajor(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-semibold focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Payment Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Ref / Note</label>
            <input
              type="text"
              placeholder="UPI ref, etc."
              value={referenceNote}
              onChange={(e) => setReferenceNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-300"
          >
            {saving ? 'Recording…' : 'Record Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
