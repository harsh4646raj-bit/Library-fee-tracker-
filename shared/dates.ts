const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateParts(dateStr: string): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date format (expected YYYY-MM-DD): ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return { year, month, day };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatISODateUTC(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function todayLocalISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function addDays(dateStr: string, days: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return formatISODateUTC(d);
}

export function diffDays(fromDateStr: string, toDateStr: string): number {
  const a = parseDateParts(fromDateStr);
  const b = parseDateParts(toDateStr);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

export function addMonthsClamped(dateStr: string, months: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const totalMonths = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(day, maxDay);
  return `${targetYear}-${pad2(targetMonth)}-${pad2(clampedDay)}`;
}

/**
 * Computes inclusive membership end date for a calendar-month duration.
 * E.g. 2026-01-01 + 1 month => 2026-01-31
 *      2026-01-31 + 1 month => 2026-02-27 (clamped to Feb 28 minus 1 day)
 *      2024-01-31 + 1 month => 2024-02-28 (leap year Feb 29 minus 1 day)
 */
export function computeMembershipEndDate(startDate: string, durationMonths: number): string {
  if (!Number.isInteger(durationMonths) || durationMonths < 1) {
    throw new Error('durationMonths must be an integer >= 1');
  }
  return addDays(addMonthsClamped(startDate, durationMonths), -1);
}

/**
 * If the latest active membership expires today or later, renewal starts the next day
 * so no paid days are lost. Otherwise starts today.
 */
export function defaultRenewalStartDate(latestEndDate: string | null, today: string): string {
  if (latestEndDate && latestEndDate >= today) {
    return addDays(latestEndDate, 1);
  }
  return today;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || !ISO_DATE_RE.test(dateStr)) return dateStr;
  const { year, month, day } = parseDateParts(dateStr);
  return `${pad2(day)} ${SHORT_MONTHS[month - 1]} ${year}`;
}
