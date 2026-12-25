import { useState } from 'react';
import { RefreshCw, Search, UserPlus } from 'lucide-react';
import type { MembershipView, Settings, StudentSummary } from '../../../shared/types';
import { formatDisplayDate } from '../../../shared/dates';
import { formatMoney } from '../../../shared/money';

interface StudentsProps {
  students: StudentSummary[];
  settings: Settings | null;
  search: string;
  onSearchChange: (val: string) => void;
  onNewAdmission: () => void;
  onOpenStudent: (id: number) => void;
  onRenew: (studentId: number, studentName: string, latest: MembershipView | null) => void;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?';
}

export function Students({
  students,
  settings,
  search,
  onSearchChange,
  onNewAdmission,
  onOpenStudent,
  onRenew,
}: StudentsProps) {
  const currency = settings?.currency_symbol ?? '₹';
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'dues' | 'left'>('all');

  const filtered = students.filter((s) => {
    if (statusFilter === 'left') return s.status === 'inactive';
    if (statusFilter === 'active') return s.status === 'active' && s.current_membership?.membership_status === 'active';
    if (statusFilter === 'expired') return s.status === 'active' && s.current_membership?.membership_status === 'expired';
    if (statusFilter === 'dues') return s.total_balance_due > 0;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Students</h1>
          <p className="mt-0.5 text-sm text-stone-500">{students.length} total students registered</p>
        </div>
        <button
          type="button"
          onClick={onNewAdmission}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
        >
          <UserPlus className="h-4 w-4" />
          New Admission
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            placeholder="Search by name, phone, code, or seat number…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-10 pr-3 text-sm shadow-2xs focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
          />
        </div>
        <div className="flex gap-1.5">
          {(['all', 'active', 'expired', 'dues', 'left'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize border transition ${
                statusFilter === f
                  ? 'border-[#112e32] bg-[#112e32] text-white'
                  : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-50'
              }`}
            >
              {f === 'dues' ? 'Has Dues' : f === 'left' ? 'Left' : f}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
        {filtered.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-stone-400">No students match this filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Seat & Shift</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3">Balance Due</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((s) => {
                  const m = s.current_membership;
                  const statusBadge =
                    m?.membership_status === 'active'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : m?.membership_status === 'upcoming'
                        ? 'bg-teal-50 text-teal-700 border-teal-200'
                        : m?.membership_status === 'expired'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-stone-100 text-stone-600 border-stone-200';

                  return (
                    <tr key={s.id} className="transition hover:bg-stone-50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-100 text-xs font-bold text-teal-800">
                            {getInitials(s.full_name)}
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => onOpenStudent(s.id)}
                              className="font-semibold text-stone-900 hover:text-teal-700"
                            >
                              {s.full_name}
                            </button>
                            <div className="text-xs text-stone-500">
                              {s.student_code} • {s.phone}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-stone-700">
                        {m
                          ? `Seat ${m.seat_number} • ${s.active_shift_names.length > 0 ? s.active_shift_names.join(' + ') : m.shift_name}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {s.status === 'inactive' ? (
                          <span className="inline-block rounded-full border border-stone-300 bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                            Left
                          </span>
                        ) : (
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadge}`}>
                            {m ? m.membership_status : 'No plan'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium tabular-nums text-stone-800">
                        {s.paid_until ? formatDisplayDate(s.paid_until) : m ? formatDisplayDate(m.end_date) : '—'}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {s.total_balance_due > 0 ? (
                          <span className="text-rose-700">{formatMoney(s.total_balance_due, currency)}</span>
                        ) : (
                          <span className="text-emerald-700">Paid</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => onRenew(s.id, s.full_name, s.latest_membership ?? m)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Renew
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStudent(s.id)}
                            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            View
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
    </div>
  );
}
