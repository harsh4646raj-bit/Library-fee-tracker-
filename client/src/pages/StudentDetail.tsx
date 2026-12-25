import { useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeft, Ban, MessageCircle, RefreshCw, Send, Trash2, UserCheck, UserMinus } from 'lucide-react';
import type {
  MembershipView,
  PhoneReceiptPayload,
  Settings,
  StudentDetailResponse,
} from '../../../shared/types';
import { formatDisplayDate, todayLocalISO } from '../../../shared/dates';
import { formatMoney } from '../../../shared/money';
import { buildWhatsAppUrl, PAYMENT_METHOD_LABELS, renderTemplate } from '../../../shared/messages';
import { api } from '../api';
import { Modal } from '../components/Modal';

interface StudentDetailProps {
  detail: StudentDetailResponse;
  settings: Settings | null;
  onBack: () => void;
  onRenew: (studentId: number, studentName: string, latest: MembershipView | null) => void;
  onCollect: (m: MembershipView) => void;
  onOpenReceipt: (receipt: PhoneReceiptPayload) => void;
  onReload: () => void;
  onDeleted: () => void;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?';
}

export function StudentDetail({
  detail,
  settings,
  onBack,
  onRenew,
  onCollect,
  onOpenReceipt,
  onReload,
  onDeleted,
}: StudentDetailProps) {
  const {
    student,
    current_membership: cur,
    latest_membership: latest,
    paid_until,
    active_shift_names,
    memberships,
    payments,
    total_balance_due,
  } = detail;
  const effectiveExpiry = paid_until ?? cur?.end_date ?? null;
  const hasAdvanceRenewal = Boolean(cur && latest && latest.end_date > cur.end_date);
  const currency = settings?.currency_symbol ?? '₹';
  const today = todayLocalISO();

  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [fullName, setFullName] = useState(student.full_name);
  const [phone, setPhone] = useState(student.phone);
  const [idProof, setIdProof] = useState(student.id_proof_note);
  const [notes, setNotes] = useState(student.notes);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setEditError(null);
    try {
      await api.updateStudent(student.id, {
        full_name: fullName,
        phone,
        id_proof_note: idProof,
        notes,
      });
      setEditing(false);
      onReload();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save changes');
    }
  };

  const handleVoid = async (paymentId: number) => {
    const reason = window.prompt('Reason for voiding this payment?');
    if (!reason?.trim()) return;
    await api.voidPayment(paymentId, reason.trim());
    onReload();
  };

  const handleResendReceipt = async (paymentId: number) => {
    const payload = await api.getPaymentReceipt(paymentId);
    onOpenReceipt(payload);
  };

  const handleMarkLeft = async () => {
    const ok = window.confirm(
      `Mark "${student.full_name}" as left?\n\nTheir active seat/shift will be freed immediately so another student can be admitted. Past payment history will be safely kept.`,
    );
    if (!ok) return;

    const toCancel = memberships.filter(
      (m) => !m.cancelled && (m.membership_status === 'active' || m.membership_status === 'upcoming'),
    );
    await Promise.all(toCancel.map((m) => api.cancelMembership(m.id)));
    await api.updateStudent(student.id, { status: 'inactive' });
    onReload();
  };

  const handleReactivate = async () => {
    await api.updateStudent(student.id, { status: 'active' });
    onReload();
  };

  const handleReleaseMembership = async (m: MembershipView) => {
    const ok = window.confirm(
      `Release Seat ${m.seat_number} (${m.shift_name}) for "${student.full_name}"?\n\nThis cancels this membership period and frees the seat immediately. Past payments remain in history.`,
    );
    if (!ok) return;
    await api.cancelMembership(m.id);
    onReload();
  };

  const handleConfirmDelete = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await api.deleteStudent(student.id);
      setDeleteOpen(false);
      onDeleted();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete student');
    } finally {
      setDeleting(false);
    }
  };

  const reminderUrl = (() => {
    const target = latest ?? cur;
    if (!settings || !target) return null;
    const tpl =
      total_balance_due > 0
        ? settings.template_balance_due
        : target.membership_status === 'expired'
          ? settings.template_overdue
          : settings.template_expiring;
    const msg = renderTemplate(tpl, {
      centreName: settings.centre_name,
      name: student.full_name,
      studentCode: student.student_code,
      seat: target.seat_number,
      shift: target.shift_name,
      startDate: formatDisplayDate(cur?.start_date ?? target.start_date),
      endDate: formatDisplayDate(target.end_date),
      durationMonths: target.duration_months,
      balanceDue: formatMoney(total_balance_due, currency),
      netFee: formatMoney(target.net_fee, currency),
    });
    return buildWhatsAppUrl(student.phone, msg, settings.country_code);
  })();

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Students
      </button>

      <div className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-lg font-bold text-white shadow-sm">
              {getInitials(student.full_name)}
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-teal-700">
                <span>{student.student_code}</span>
                {student.status === 'inactive' && (
                  <span className="rounded-full border border-stone-300 bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                    Left / Inactive
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold text-stone-900">{student.full_name}</h1>
              <div className="mt-1 text-sm text-stone-600">
                Phone: <strong className="tabular-nums">{student.phone}</strong>
                {student.id_proof_note ? (
                  <>
                    {' '}• Aadhaar: <strong className="tabular-nums">{student.id_proof_note}</strong>
                  </>
                ) : null}
              </div>
              {cur && (
                <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 font-semibold text-teal-800">
                    Seat {cur.seat_number} •{' '}
                    {active_shift_names.length > 0 ? active_shift_names.join(' + ') : cur.shift_name}
                  </span>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold tabular-nums text-emerald-800">
                    Expiry: {effectiveExpiry ? formatDisplayDate(effectiveExpiry) : '—'}
                  </span>
                  {hasAdvanceRenewal && (
                    <span className="rounded-full bg-stone-100 px-3 py-1 font-medium text-stone-600">
                      Current cycle ends {formatDisplayDate(cur.end_date)} • Advance paid
                    </span>
                  )}
                  {total_balance_due > 0 && (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-semibold tabular-nums text-rose-700">
                      Due: {formatMoney(total_balance_due, currency)}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {reminderUrl && (
              <a
                href={reminderUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              {editing ? 'Cancel Edit' : 'Edit'}
            </button>
            {student.status === 'active' ? (
              <button
                type="button"
                onClick={handleMarkLeft}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
              >
                <UserMinus className="h-4 w-4" />
                Mark Left
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReactivate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <UserCheck className="h-4 w-4" />
                Reactivate
              </button>
            )}
            <button
              type="button"
              onClick={() => onRenew(student.id, student.full_name, latest ?? cur)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
            >
              <RefreshCw className="h-4 w-4" />
              Renew
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
              title="Permanently delete student profile"
            >
              <Trash2 className="h-4 w-4" />
              Delete Profile
            </button>
          </div>
        </div>

        {editing && (
          <form onSubmit={handleSave} className="mt-5 grid grid-cols-1 gap-3 border-t border-stone-100 pt-4 sm:grid-cols-2">
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              placeholder="Full name"
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <input
              type="tel"
              inputMode="numeric"
              minLength={10}
              maxLength={15}
              pattern="\d{10,15}"
              title="Enter 10 to 15 digits only"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 15))}
              required
              placeholder="Phone (digits only)"
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={12}
              pattern="\d{4,12}"
              title="Enter digits only (last 4 digits or full 12-digit Aadhaar)"
              value={idProof}
              onChange={(e) => setIdProof(e.target.value.replace(/\D/g, '').slice(0, 12))}
              placeholder="Aadhaar number (digits only)"
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="General notes"
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            {editError && (
              <div className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {editError}
              </div>
            )}
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                className="rounded-xl bg-[#112e32] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a4349]"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Membership History */}
      <section className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
        <div className="border-b border-stone-100 px-5 py-3.5 text-sm font-bold text-stone-900">
          Membership History ({memberships.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-5 py-2.5">Period</th>
                <th className="px-4 py-2.5">Duration</th>
                <th className="px-4 py-2.5">Seat / Shift</th>
                <th className="px-4 py-2.5">Net Fee</th>
                <th className="px-4 py-2.5">Paid / Balance</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {memberships.map((m) => (
                <tr key={m.id} className="hover:bg-stone-50">
                  <td className="px-5 py-3 font-medium tabular-nums text-stone-900 whitespace-nowrap">
                    {formatDisplayDate(m.start_date)} – {formatDisplayDate(m.end_date)}
                  </td>
                  <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                    {m.duration_months} {m.duration_months === 1 ? 'mo' : 'mos'}
                  </td>
                  <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                    Seat {m.seat_number} • {m.shift_name}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-stone-900">{formatMoney(m.net_fee, currency)}</td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="font-medium text-emerald-700">{formatMoney(m.amount_paid, currency)}</span>
                    {m.balance_due > 0 && !(m.cancelled && m.start_date > today) && (
                      <span className="ml-1.5 font-semibold text-rose-700">
                        (Due {formatMoney(m.balance_due, currency)})
                      </span>
                    )}
                    {m.cancelled && m.start_date > today && m.amount_paid === 0 && (
                      <span className="ml-1.5 text-xs font-medium text-stone-400">(No due)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 capitalize text-stone-700">{m.membership_status}</td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      {m.balance_due > 0 && !(m.cancelled && m.start_date > today) && (
                        <button
                          type="button"
                          onClick={() => onCollect(m)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Collect
                        </button>
                      )}
                      {!m.cancelled && (m.membership_status === 'active' || m.membership_status === 'upcoming') && (
                        <button
                          type="button"
                          onClick={() => handleReleaseMembership(m)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Release Seat
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment Ledger */}
      <section className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
        <div className="border-b border-stone-100 px-5 py-3.5 text-sm font-bold text-stone-900">
          Payment History ({payments.length})
        </div>
        {payments.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-stone-400">No payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-5 py-2.5">Receipt #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Expiry</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {payments.map((p) => (
                  <tr key={p.id} className={p.is_voided ? 'bg-stone-50 opacity-60 line-through' : 'hover:bg-stone-50'}>
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-stone-900 whitespace-nowrap">
                      {p.receipt_number}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-stone-700 whitespace-nowrap">
                      {formatDisplayDate(p.paid_at.slice(0, 10))}
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-stone-900 whitespace-nowrap">
                      {formatMoney(p.amount, currency)}
                    </td>
                    <td className="px-4 py-3 text-stone-700">{PAYMENT_METHOD_LABELS[p.payment_method]}</td>
                    <td className="px-4 py-3 tabular-nums text-stone-700 whitespace-nowrap">
                      {formatDisplayDate(p.end_date)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {!p.is_voided && (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleResendReceipt(p.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <Send className="h-3 w-3" />
                            Send to Phone
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVoid(p.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Ban className="h-3 w-3" />
                            Void
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {/* Permanent Delete Confirmation Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title="Delete Student Profile?"
        subtitle={`${student.full_name} (${student.student_code})`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="space-y-1">
              <div className="font-bold">Warning: Permanent Deletion</div>
              <p>
                This will permanently delete <strong>{student.full_name}</strong>'s complete profile,{' '}
                <strong>{memberships.length} membership record(s)</strong>, and{' '}
                <strong>{payments.length} payment record(s)</strong> from the system.
              </p>
              <p className="font-semibold text-rose-800">This action cannot be undone.</p>
            </div>
          </div>

          {deleteError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {deleteError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteOpen(false)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 disabled:bg-rose-300"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Deleting…' : 'Confirm Delete'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
