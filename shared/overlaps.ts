const MINUTES_PER_DAY = 1440;

export function dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

function normalizeInterval(startMinute: number, endMinute: number): [number, number] {
  if (endMinute <= startMinute) {
    return [startMinute, endMinute + MINUTES_PER_DAY];
  }
  return [startMinute, endMinute];
}

/**
 * Returns true if two daily shift time windows overlap on the same seat.
 * Half-open intervals [start, end) so adjacent shifts like 06:00-12:00 and
 * 12:00-18:00 do NOT conflict. Overnight shifts (end <= start) wrap past midnight.
 */
export function shiftTimesOverlap(
  aStartMin: number,
  aEndMin: number,
  bStartMin: number,
  bEndMin: number,
): boolean {
  const [a0, a1] = normalizeInterval(aStartMin, aEndMin);
  const [b0, b1] = normalizeInterval(bStartMin, bEndMin);

  for (const offset of [-MINUTES_PER_DAY, 0, MINUTES_PER_DAY]) {
    if (a0 < b1 + offset && b0 + offset < a1) {
      return true;
    }
  }
  return false;
}

export function minutesToTimeLabel(minutes: number): string {
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h24 = Math.floor(m / 60);
  const min = m % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(min).padStart(2, '0')} ${suffix}`;
}

export function minutesToHHMM(minutes: number): string {
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function timeStringToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) throw new Error(`Invalid time string (expected HH:MM): ${hhmm}`);
  const h = Number(match[1]);
  const min = Number(match[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) {
    throw new Error(`Time out of range: ${hhmm}`);
  }
  return h * 60 + min;
}
