import {
  AlertTriangle,
  Clock,
  CreditCard,
  Grid3X3,
  MessageCircle,
  RefreshCw,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { DashboardResponse, MembershipView, Settings } from '../../../shared/types';
import { formatDisplayDate } from '../../../shared/dates';
import { formatMoney } from '../../../shared/money';
import { buildWhatsAppUrl, renderTemplate } from '../../../shared/messages';

interface DashboardProps {
  data: DashboardResponse | null;
  settings: Settings | null;
  onNewAdmission: () => void;
  onRenew: (m: MembershipView) => void;
  onCollect: (m: MembershipView) => void;
  onOpenStudent: (studentId: number) => void;
  onOpenSeats: () => void;
}

export function Dashboard({
  data,
  settings,
  onNewAdmission,
  onRenew,
  onCollect,
  onOpenStudent,
  onOpenSeats,
}: DashboardProps) {
  const currency = settings?.currency_symbol ?? '₹';

  const makeReminderUrl = (
    m: MembershipView,
    kind: 'expiring' | 'overdue' | 'balance_due',
  ): string | null => {
    if (!settings) return null;
    const tpl =
      kind === 'expiring'
        ? settings.template_expiring
        : kind === 'overdue'
          ? settings.template_overdue
          : settings.template_balance_due;
    const msg = renderTemplate(tpl, {
      centreName: settings.centre_name,
      name: m.student_name,
      studentCode: m.student_code,
      seat: m.seat_number,
      shift: m.shift_name,
      startDate: formatDisplayDate(m.start_date),
      endDate: formatDisplayDate(m.end_date),
      durationMonths: m.duration_months,
      balanceDue: formatMoney(m.balance_due, currency),
      netFee: formatMoney(m.net_fee, currency),
    });
    return buildWhatsAppUrl(m.student_phone, msg, settings.country_code);
  };

  if (!data) {
    return <div className="py-16 text-center text-sm text-stone-500">Loading dashboard…</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Dashboard</h1>
          <p className="mt-0.5 text-sm text-stone-500">Today • {formatDisplayDate(data.today)}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onOpenSeats}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 shadow-2xs transition hover:bg-stone-50"
          >
            <Grid3X3 className="h-4 w-4 text-teal-700" />
            Seat Grid
          </button>
          <button
            type="button"
            onClick={onNewAdmission}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
          >
            <UserPlus className="h-4 w-4" />
            New Admission
          </button>
        </div>
      </div>

      {data.total_seats === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-2xs">
          <strong>Quick start:</strong> You haven't added any seats yet. Open <strong>Settings → Seat Manager</strong> to bulk-generate seats (for example, 1 to 60).
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Collected Today</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Wallet className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-stone-900">
            {formatMoney(data.collected_today, currency)}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            This month:{' '}
            <strong className="tabular-nums text-stone-700">
              {formatMoney(data.collected_this_month, currency)}
            </strong>
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Active Members</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Users className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-stone-900">{data.active_members}</div>
          <div className="mt-1 text-xs text-stone-500">
            {data.occupied_seat_slots} occupied slots across {data.total_seats} seats
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Expiring Soon</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Clock className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-amber-700">{data.expiring_soon.length}</div>
          <div className="mt-1 text-xs text-stone-500">
            Within next {settings?.expiring_soon_days ?? 3} days
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Pending Dues</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <CreditCard className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-rose-700">
            {formatMoney(data.total_pending_dues, currency)}
          </div>
          <div className="mt-1 text-xs text-stone-500">{data.pending_dues.length} unpaid / partial plans</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Expiring Soon */}
        <section className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-100 bg-amber-50/40 px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900">
              <Clock className="h-4 w-4 text-amber-600" />
              Expiring Soon
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                {data.expiring_soon.length}
              </span>
            </h2>
          </div>
          {data.expiring_soon.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-stone-400">
              All clear — no memberships expiring soon.
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {data.expiring_soon.map((m) => {
                const wa = makeReminderUrl(m, 'expiring');
                return (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-stone-50">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenStudent(m.student_id)}
                        className="truncate text-sm font-semibold text-stone-900 hover:text-teal-700"
                      >
                        {m.student_name}
                      </button>
                      <div className="text-xs text-stone-500">
                        Seat {m.seat_number} • {m.shift_name} • Expires{' '}
                        <strong className="text-amber-700">{formatDisplayDate(m.end_date)}</strong>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                          title="Send WhatsApp reminder"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onRenew(m)}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Renew
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Overdue */}
        <section className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-100 bg-rose-50/40 px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Overdue / Expired
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800">
                {data.overdue.length}
              </span>
            </h2>
          </div>
          {data.overdue.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-stone-400">No overdue memberships.</div>
          ) : (
            <div className="divide-y divide-stone-100">
              {data.overdue.slice(0, 8).map((m) => {
                const wa = makeReminderUrl(m, 'overdue');
                return (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-stone-50">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenStudent(m.student_id)}
                        className="truncate text-sm font-semibold text-stone-900 hover:text-teal-700"
                      >
                        {m.student_name}
                      </button>
                      <div className="text-xs text-stone-500">
                        Seat {m.seat_number} • {m.shift_name} • Expired{' '}
                        <strong className="text-rose-700">{formatDisplayDate(m.end_date)}</strong>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                          title="Send WhatsApp reminder"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onRenew(m)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#112e32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a4349]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Renew
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Pending Balance Dues */}
      <section className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-stone-900">
            Pending Balance Dues
            <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-bold text-stone-700">
              {data.pending_dues.length}
            </span>
          </h2>
        </div>
        {data.pending_dues.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-stone-400">All memberships are fully paid!</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Seat / Shift</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Balance Due</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.pending_dues.map((m) => {
                  const wa = makeReminderUrl(m, 'balance_due');
                  return (
                    <tr key={m.id} className="transition hover:bg-stone-50">
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenStudent(m.student_id)}
                          className="font-semibold text-stone-900 hover:text-teal-700"
                        >
                          {m.student_name}
                        </button>
                        <div className="text-xs text-stone-500">{m.student_phone}</div>
                      </td>
                      <td className="px-4 py-3 text-stone-700">
                        Seat {m.seat_number} • {m.shift_name}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-stone-700">{formatDisplayDate(m.end_date)}</td>
                      <td className="px-4 py-3 font-bold tabular-nums text-rose-700">
                        {formatMoney(m.balance_due, currency)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {wa && (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                              title="Send due reminder on WhatsApp"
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
      </section>
    </div>
  );
}
