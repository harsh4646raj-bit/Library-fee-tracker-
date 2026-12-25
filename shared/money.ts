export function toMinorUnits(majorAmount: number | string): number {
  const num = typeof majorAmount === 'string' ? Number(majorAmount.trim()) : majorAmount;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromMinorUnits(minorAmount: number): number {
  return Math.round(minorAmount) / 100;
}

export function formatMoney(minorAmount: number, currencySymbol = '₹'): string {
  const major = fromMinorUnits(minorAmount);
  const hasDecimals = minorAmount % 100 !== 0;
  const formatted = major.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${currencySymbol}${formatted}`;
}
