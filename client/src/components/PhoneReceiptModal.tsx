import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, MessageCircle, Smartphone, AlertTriangle, Check } from 'lucide-react';
import type { PhoneReceiptPayload, Settings } from '../../../shared/types';
import { formatDisplayDate } from '../../../shared/dates';
import { formatMoney } from '../../../shared/money';
import { buildSmsUrl, buildWhatsAppUrl, PAYMENT_METHOD_LABELS } from '../../../shared/messages';
import { Modal } from './Modal';

interface PhoneReceiptModalProps {
  receipt: PhoneReceiptPayload | null;
  settings: Settings | null;
  onClose: () => void;
}

export function PhoneReceiptModal({ receipt, settings, onClose }: PhoneReceiptModalProps) {
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (receipt) {
      setMessage(receipt.renderedMessage);
      setCopied(false);
    }
  }, [receipt]);

  if (!receipt) return null;

  const currency = settings?.currency_symbol ?? '₹';
  const countryCode = settings?.country_code ?? '91';
  const whatsappUrl = buildWhatsAppUrl(receipt.phone, message, countryCode);
  const smsUrl = buildSmsUrl(receipt.phone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <Modal
      open={Boolean(receipt)}
      onClose={onClose}
      title="Payment Done — Send Receipt to Phone"
      subtitle={`Receipt ${receipt.receiptNumber} • ${PAYMENT_METHOD_LABELS[receipt.paymentMethod]}`}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <CheckCircle2 className="h-9 w-9 shrink-0 text-emerald-600" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-emerald-800">Payment Recorded Successfully</div>
            <div className="text-2xl font-bold text-emerald-950">
              {formatMoney(receipt.amountPaid, currency)}
            </div>
          </div>
          <div className="rounded-lg bg-white px-3 py-2 text-right shadow-xs border border-emerald-200">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Expiry Date
            </div>
            <div className="text-base font-bold text-emerald-700">
              {formatDisplayDate(receipt.endDate)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm sm:grid-cols-4">
          <div>
            <div className="text-xs text-slate-500">Student</div>
            <div className="font-semibold text-slate-900 truncate">{receipt.studentName}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Seat / Shift</div>
            <div className="font-semibold text-slate-900">
              {receipt.seatNumber} • {receipt.shiftName}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Phone</div>
            <div className="font-semibold text-slate-900">{receipt.phone || '—'}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Balance Due</div>
            <div className={`font-semibold ${receipt.balanceDue > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
              {formatMoney(receipt.balanceDue, currency)}
            </div>
          </div>
        </div>

        {!whatsappUrl && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Phone number is missing or invalid. Copy the message below or update the student's phone number.</span>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Receipt Message Preview (editable before sending)
          </label>
          <textarea
            rows={8}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-500 cursor-not-allowed"
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </button>
          )}

          {smsUrl && (
            <a
              href={smsUrl}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Smartphone className="h-4 w-4" />
              SMS
            </a>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied!' : 'Copy'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
