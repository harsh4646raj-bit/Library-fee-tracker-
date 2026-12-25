import type { PaymentMethod } from './types.js';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank_transfer: 'Bank Transfer',
  other: 'Other',
};

export function normalizePhone(phone: string, defaultCountryCode = '91'): string | null {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.length === 10 && defaultCountryCode
    ? `${defaultCountryCode.replace(/\D/g, '')}${digits}`
    : digits;
  if (normalized.length < 10 || normalized.length > 15) return null;
  return normalized;
}

export function renderTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const value = vars[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

export function buildWhatsAppUrl(
  phone: string,
  message: string,
  defaultCountryCode = '91',
): string | null {
  const normalized = normalizePhone(phone, defaultCountryCode);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUrl(phone: string, message: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return `sms:${digits}?body=${encodeURIComponent(message)}`;
}
