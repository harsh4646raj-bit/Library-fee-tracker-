import { useMemo, useState } from 'react';
import { Calendar, Plus } from 'lucide-react';
import type { MembershipView, SeatMatrixResponse, SeatMatrixSlot } from '../../../shared/types';
import { formatDisplayDate } from '../../../shared/dates';
import { minutesToTimeLabel } from '../../../shared/overlaps';

interface SeatsGridProps {
  matrix: SeatMatrixResponse | null;
  selectedDate: string;
  onDateChange: (date: string) => void;
  onAssignSlot: (seatId: number, shiftId: number) => void;
  onOpenStudent: (studentId: number) => void;
  onRenew: (m: MembershipView) => void;
}

const STATUS_STYLES: Record<SeatMatrixSlot['status'], string> = {
  available: 'border-dashed border-emerald-400/80 bg-white text-emerald-800 hover:border-emerald-500 hover:bg-emerald-50',
  occupied: 'border-indigo-400 border-l-4 border-l-indigo-600 bg-indigo-100/90 text-indigo-950 hover:bg-indigo-200/80',
  expiring_soon: 'border-amber-400 border-l-4 border-l-amber-500 bg-amber-100 text-amber-950 hover:bg-amber-200/80',
  overdue: 'border-rose-400 border-l-4 border-l-rose-600 bg-rose-100 text-rose-950 hover:bg-rose-200/80',
};

export function SeatsGrid({
  matrix,
  selectedDate,
  onDateChange,
  onAssignSlot,
  onOpenStudent,
  onRenew,
}: SeatsGridProps) {
  const [zoneFilter, setZoneFilter] = useState('all');
  const [shiftFilter, setShiftFilter] = useState<string>('all');

  const zones = useMemo(() => {
    if (!matrix) return [];
    return [...new Set(matrix.rows.map((r) => r.seat.zone))];
  }, [matrix]);

  const filteredRows = useMemo(() => {
    if (!matrix) return [];
    return matrix.rows.filter((r) => zoneFilter === 'all' || r.seat.zone === zoneFilter);
  }, [matrix, zoneFilter]);

  const counts = useMemo(() => {
    const c = { available: 0, occupied: 0, expiring_soon: 0, overdue: 0 };
    for (const row of filteredRows) {
      const relevant = row.slots.filter(
        (slot) => shiftFilter === 'all' || String(slot.shift_id) === shiftFilter,
      );
      if (relevant.length === 0) continue;
      if (relevant.some((s) => s.status === 'expiring_soon')) c.expiring_soon++;
      else if (relevant.some((s) => s.status === 'overdue')) c.overdue++;
      else if (relevant.some((s) => s.status === 'occupied')) c.occupied++;
      else c.available++;
    }
    return c;
  }, [filteredRows, shiftFilter]);

  if (!matrix) {
    return <div className="py-16 text-center text-sm text-stone-500">Loading seat grid…</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Seats & Shifts Grid</h1>
          <p className="mt-0.5 text-sm text-stone-500">
            Click a green slot to admit a student, or any occupied slot to open their profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 shadow-2xs">
            <Calendar className="h-4 w-4 text-teal-700" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="text-sm font-medium text-stone-800 focus:outline-none"
            />
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 shadow-2xs"
          >
            <option value="all">All Zones</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 shadow-2xs"
          >
            <option value="all">All Shifts</option>
            {matrix.shifts.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live legend with seat counts */}
      <div className="flex flex-wrap gap-2.5 text-xs font-semibold">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-emerald-400 bg-white px-3 py-1 text-emerald-800">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Available Seats ({counts.available})
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400 bg-indigo-100 px-3 py-1 text-indigo-900">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
          Occupied Seats ({counts.occupied})
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-100 px-3 py-1 text-amber-900">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          Expiring Soon ({counts.expiring_soon})
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400 bg-rose-100 px-3 py-1 text-rose-900">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
          Recently Expired ({counts.overdue})
        </span>
      </div>

      {filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center text-sm text-stone-500">
          No seats found. Go to <strong>Settings → Seat Manager</strong> to bulk-add seats.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredRows.map((row) => (
            <div
              key={row.seat.id}
              className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-xs transition hover:shadow-sm"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-base font-bold text-stone-900">Seat {row.seat.seat_number}</span>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600">
                  {row.seat.zone}
                </span>
              </div>
              <div className="space-y-2">
                {row.slots
                  .filter((slot) => shiftFilter === 'all' || String(slot.shift_id) === shiftFilter)
                  .map((slot) => {
                    const occupant = slot.membership ?? slot.conflict_membership;
                    const isBlockedByOther = !slot.membership && Boolean(slot.conflict_membership);

                    return (
                      <button
                        key={slot.shift_id}
                        type="button"
                        onClick={() => {
                          if (slot.status === 'available') {
                            onAssignSlot(row.seat.id, slot.shift_id);
                          } else if (slot.membership) {
                            onOpenStudent(slot.membership.student_id);
                          } else if (slot.conflict_membership) {
                            onOpenStudent(slot.conflict_membership.student_id);
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${STATUS_STYLES[slot.status]}`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span
                              className="inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: slot.shift_color }}
                            />
                            {slot.shift_name}
                            <span className="font-normal opacity-70">
                              {minutesToTimeLabel(slot.start_minute)}
                            </span>
                          </div>
                          {occupant ? (
                            <div className="mt-0.5 truncate opacity-90">
                              {occupant.student_name}
                              {isBlockedByOther
                                ? ` (${occupant.shift_name})`
                                : ` • Exp ${formatDisplayDate(occupant.end_date)}`}
                            </div>
                          ) : (
                            <div className="mt-0.5 opacity-80">Available — Click to admit</div>
                          )}
                        </div>
                        {slot.status === 'available' ? (
                          <Plus className="h-4 w-4 shrink-0" />
                        ) : slot.status === 'overdue' && slot.membership ? (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              onRenew(slot.membership!);
                            }}
                            className="shrink-0 rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-bold shadow-2xs hover:bg-white"
                          >
                            Renew
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
