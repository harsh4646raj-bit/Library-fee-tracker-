import { useState } from 'react';
import { Ban, Download, MessageCircle, Send } from 'lucide-react';
import type { MembershipView, PaymentView, PhoneReceiptPayload, Settings } from '../../../shared/types';
import { formatDisplayDate } from '../../../shared/dates';
import { formatMoney } from '../../../shared/money';
import { buildWhatsAppUrl, PAYMENT_METHOD_LABELS, renderTemplate } from '../../../shared/messages';
import { api } from '../api';

interface PaymentsProps {
  payments: PaymentView[];
  dues: MembershipView[];
  settings: Settings | null;
  includeVoided: boolean;
  onToggleVoided: (val: boolean) => void;
  methodFilter: string;
  onMethodFilterChange: (val: string) => void;
  onOpenReceipt: (receipt: PhoneReceiptPayload) => void;
  onCollect: (m: MembershipView) => void;
  onOpenStudent: (studentId: number) => void;
  onReload: () => void;
}

export function Payments({
  payments,
  dues,
  settings,
  includeVoided,
  onToggleVoided,
  methodFilter,
  onMethodFilterChange,
  onOpenReceipt,
  onCollect,
  onOpenStudent,
  onReload,
}: PaymentsProps) {
  const [tab, setTab] = useState<'ledger' | 'dues'>('ledger');
  const currency = settings?.currency_symbol ?? '₹';

  const handleVoid = async (id: number) => {
    const reason = window.prompt('Enter reason for voiding this payment:');
    if (!reason?.trim()) return;
    await api.voidPayment(id, reason.trim());
    onReload();
  };

  const handleSendReceipt = async (id: number) => {
    const payload = await api.getPaymentReceipt(id);
    onOpenReceipt(payload);
  };

  const totalCollected = payments
    .filter((p) => !p.is_voided)
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Payments & Dues</h1>
          <p className="mt-0.5 text-sm text-stone-500">
            Total collected:{' '}
            <strong className="tabular-nums text-emerald-700">{formatMoney(totalCollected, currency)}</strong>
          </p>
        </div>
        <a
          href={`/api/payments/export.csv?method=${encodeURIComponent(methodFilter)}&includeVoided=${includeVoided}`}
          className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-2xs hover:bg-stone-50"
        >
          <Download className="h-4 w-4 text-teal-700" />
          Export CSV
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'ledger'
                ? 'bg-[#112e32] text-white shadow-xs'
                : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            All Payments ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('dues')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'dues'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            Pending Dues ({dues.length})
          </button>
        </div>

        {tab === 'ledger' && (
          <div className="flex items-center gap-3">
            <select
              value={methodFilter}
              onChange={(e) => onMethodFilterChange(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700"
            >
              <option value="all">All Methods</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </select>
            <label className="inline-flex items-center gap-2 text-sm text-stone-600">
              <input
                type="checkbox"
                checked={includeVoided}
                onChange={(e) => onToggleVoided(e.target.checked)}
                className="rounded border-stone-300 text-teal-700 focus:ring-teal-600"
              />
              Show voided
            </label>
          </div>
        )}
      </div>

      {tab === 'ledger' ? (
        <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
          {payments.length === 0 ? (
            <div className="px-5 py-14 text-center text-sm text-stone-400">No payments recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-5 py-3">Receipt #</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Seat / Shift</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Expiry</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {payments.map((p) => (
                    <tr key={p.id} className={p.is_voided ? 'bg-stone-50 opacity-60 line-through' : 'hover:bg-stone-50'}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-stone-900 whitespace-nowrap">
                        {p.receipt_number}
                        <div className="font-sans text-[11px] font-normal text-stone-500">
                          {formatDisplayDate(p.paid_at.slice(0, 10))}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-stone-900">
                        <button
                          type="button"
                          onClick={() => onOpenStudent(p.student_id)}
                          className="hover:text-teal-700 text-left"
                        >
                          {p.student_name}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        Seat {p.seat_number} • {p.shift_name}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-stone-900 whitespace-nowrap">
                        {formatMoney(p.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-stone-700">{PAYMENT_METHOD_LABELS[p.payment_method]}</td>
                      <td className="px-4 py-3 tabular-nums text-stone-700 whitespace-nowrap">
                        {formatDisplayDate(p.end_date)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenStudent(p.student_id)}
                            className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            View
                          </button>
                          {!p.is_voided && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSendReceipt(p.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <Send className="h-3.5 w-3.5" />
                                Send Receipt
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVoid(p.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                Void
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
          {dues.length === 0 ? (
            <div className="px-5 py-14 text-center text-sm text-stone-400">No pending dues!</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-4 py-3">Seat / Shift</th>
                    <th className="px-4 py-3">Expiry</th>
                    <th className="px-4 py-3">Net Fee</th>
                    <th className="px-4 py-3">Paid</th>
                    <th className="px-4 py-3">Balance Due</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {dues.map((m) => {
                    const wa = settings
                      ? buildWhatsAppUrl(
                          m.student_phone,
                          renderTemplate(settings.template_balance_due, {
                            centreName: settings.centre_name,
                            name: m.student_name,
                            seat: m.seat_number,
                            shift: m.shift_name,
                            endDate: formatDisplayDate(m.end_date),
                            balanceDue: formatMoney(m.balance_due, currency),
                          }),
                          settings.country_code,
                        )
                      : null;
                    return (
                      <tr key={m.id} className="hover:bg-stone-50">
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenStudent(m.student_id)}
                            className="font-semibold text-stone-900 hover:text-teal-700 text-left"
                          >
                            {m.student_name}
                          </button>
                          <div className="text-xs text-stone-500">{m.student_phone}</div>
                        </td>
                        <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                          Seat {m.seat_number} • {m.shift_name}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-stone-700 whitespace-nowrap">
                          {formatDisplayDate(m.end_date)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-stone-700">
                          {formatMoney(m.net_fee, currency)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-emerald-700">
                          {formatMoney(m.amount_paid, currency)}
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums text-rose-700">
                          {formatMoney(m.balance_due, currency)}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenStudent(m.student_id)}
                              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                            >
                              View
                            </button>
                            {wa && (
                              <a
                                href={wa}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                              >
                                <MessageCircle className="h-4 w-4" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onCollect(m)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Collect
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
