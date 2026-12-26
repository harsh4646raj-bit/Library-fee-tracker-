import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronRight, Database, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import type { Seat, Settings, Shift } from '../../../shared/types';
import { formatMoney, toMinorUnits } from '../../../shared/money';
import { minutesToTimeLabel, timeStringToMinutes } from '../../../shared/overlaps';
import { api } from '../api';

interface SettingsPageProps {
  settings: Settings | null;
  shifts: Shift[];
  seats: Seat[];
  pinEnabled: boolean;
  onPinStatusChange: (enabled: boolean) => void;
  onReload: () => void;
  onToast: (msg: string) => void;
}

const AUTO_FILL_TAGS = [
  { tag: '{{centreName}}', label: 'Centre Name' },
  { tag: '{{name}}', label: 'Student Name' },
  { tag: '{{seat}}', label: 'Seat Number' },
  { tag: '{{shift}}', label: 'Shift Name' },
  { tag: '{{startDate}}', label: 'Start Date' },
  { tag: '{{endDate}}', label: 'Expiry Date' },
  { tag: '{{receiptNumber}}', label: 'Receipt ID' },
  { tag: '{{amountPaid}}', label: 'Amount Paid' },
  { tag: '{{balanceDue}}', label: 'Balance Due' },
  { tag: '{{paymentMethod}}', label: 'Payment Mode' },
];

export function SettingsPage({
  settings,
  shifts,
  seats,
  pinEnabled,
  onPinStatusChange,
  onReload,
  onToast,
}: SettingsPageProps) {
  const [form, setForm] = useState<Settings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Bulk seat generator
  const [bulkPrefix, setBulkPrefix] = useState('');
  const [bulkFrom, setBulkFrom] = useState('1');
  const [bulkTo, setBulkTo] = useState('30');
  const [bulkZone, setBulkZone] = useState('General');

  // New shift form
  const [shiftName, setShiftName] = useState('');
  const [shiftStart, setShiftStart] = useState('06:00');
  const [shiftEnd, setShiftEnd] = useState('12:00');
  const [shiftFee, setShiftFee] = useState('600');
  const [shiftColor] = useState('#0d9488');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  if (!form) {
    return <div className="py-16 text-center text-sm text-stone-500">Loading settings…</div>;
  }

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateSettings({
        centre_name: form.centre_name,
        centre_phone: form.centre_phone,
        centre_address: form.centre_address,
        currency_symbol: form.currency_symbol,
        country_code: form.country_code,
        receipt_prefix: form.receipt_prefix,
        expiring_soon_days: form.expiring_soon_days,
        grace_period_days: form.grace_period_days,
        auto_prompt_phone_receipt: form.auto_prompt_phone_receipt,
        template_receipt: form.template_receipt,
        template_expiring: form.template_expiring,
        template_overdue: form.template_overdue,
        template_balance_due: form.template_balance_due,
      });
      onToast('Settings saved');
      onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSeats = async (e: FormEvent) => {
    e.preventDefault();
    const res = await api.bulkCreateSeats({
      prefix: bulkPrefix,
      from: Number(bulkFrom),
      to: Number(bulkTo),
      zone: bulkZone,
    });
    onToast(`Added ${res.created} seats (${res.skipped} already existed)`);
    onReload();
  };

  const handleBulkRemoveSeats = async () => {
    const from = Number(bulkFrom);
    const to = Number(bulkTo);
    if (!from || !to || to < from) return;
    const label = `${bulkPrefix}${from} to ${bulkPrefix}${to}`;
    const ok = window.confirm(
      `Remove seats ${label}?\n\nOccupied seats with active/upcoming students will be safely skipped.`,
    );
    if (!ok) return;
    const res = await api.bulkRemoveSeats({ prefix: bulkPrefix, from, to });
    const parts = [`Removed ${res.removed + res.deactivated} seats`];
    if (res.skippedOccupied > 0) parts.push(`${res.skippedOccupied} occupied skipped`);
    onToast(parts.join(' • '));
    onReload();
  };

  const handleAddShift = async (e: FormEvent) => {
    e.preventDefault();
    await api.createShift({
      name: shiftName,
      start_minute: timeStringToMinutes(shiftStart),
      end_minute: timeStringToMinutes(shiftEnd),
      default_monthly_fee: toMinorUnits(shiftFee),
      color: shiftColor,
    });
    setShiftName('');
    onToast('Shift added');
    onReload();
  };

  const handleDeleteShift = async (id: number) => {
    const res = await api.deleteShift(id);
    onToast(res.deactivated ? 'Shift deactivated (referenced by memberships)' : 'Shift deleted');
    onReload();
  };

  const handleSavePin = async (e: FormEvent) => {
    e.preventDefault();
    setPinError(null);
    try {
      const res = await api.updatePin({ current_pin: currentPin || undefined, new_pin: newPin });
      onPinStatusChange(res.pin_enabled);
      setCurrentPin('');
      setNewPin('');
      onToast(res.pin_enabled ? 'Admin PIN enabled' : 'Admin PIN disabled');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Failed to update PIN');
    }
  };

  const handleDisablePin = async () => {
    setPinError(null);
    try {
      await api.updatePin({ current_pin: currentPin, new_pin: '' });
      onPinStatusChange(false);
      setCurrentPin('');
      setNewPin('');
      onToast('Admin PIN removed');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Enter your current PIN to disable');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Settings</h1>
          <p className="mt-0.5 text-sm text-stone-500">
            Manage centre details, seats, shifts, WhatsApp templates & backups.
          </p>
        </div>
        <a
          href="/api/backup"
          className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-2xs hover:bg-stone-50"
        >
          <Database className="h-4 w-4 text-teal-700" />
          Download DB Backup
        </a>
      </div>

      {/* Seat Manager */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900">Seat Manager ({seats.length} seats)</h2>
        </div>
        <form onSubmit={handleBulkSeats} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <input
            type="text"
            placeholder="Prefix (e.g. A)"
            value={bulkPrefix}
            onChange={(e) => setBulkPrefix(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="number"
            min={1}
            required
            placeholder="From"
            value={bulkFrom}
            onChange={(e) => setBulkFrom(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="number"
            min={1}
            required
            placeholder="To"
            value={bulkTo}
            onChange={(e) => setBulkTo(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="text"
            placeholder="Zone (e.g. AC)"
            value={bulkZone}
            onChange={(e) => setBulkZone(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Generate
          </button>
          <button
            type="button"
            onClick={handleBulkRemoveSeats}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-4 w-4" />
            Remove
          </button>
        </form>
        {seats.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {seats.slice(0, 60).map((s) => (
              <span
                key={s.id}
                className="rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700"
              >
                {s.seat_number}
              </span>
            ))}
            {seats.length > 60 && (
              <span className="px-2 py-1 text-xs text-stone-500">+{seats.length - 60} more</span>
            )}
          </div>
        )}
      </section>

      {/* Shift Manager */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-base font-bold text-stone-900">Shift Manager</h2>
        <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">
          {shifts.map((sh) => (
            <div key={sh.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div className="flex items-center gap-2.5">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: sh.color }} />
                <span className="font-semibold text-stone-900">{sh.name}</span>
                <span className="text-stone-500">
                  {minutesToTimeLabel(sh.start_minute)} – {minutesToTimeLabel(sh.end_minute)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold tabular-nums text-stone-800">
                  {formatMoney(sh.default_monthly_fee, form.currency_symbol)}/mo
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteShift(sh.id)}
                  className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                  title="Delete/deactivate shift"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddShift} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <input
            type="text"
            required
            placeholder="Shift name"
            value={shiftName}
            onChange={(e) => setShiftName(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm sm:col-span-2 focus:border-teal-600 focus:outline-none"
          />
          <input
            type="time"
            required
            value={shiftStart}
            onChange={(e) => setShiftStart(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="time"
            required
            value={shiftEnd}
            onChange={(e) => setShiftEnd(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="number"
            min="0"
            required
            placeholder="Monthly fee"
            value={shiftFee}
            onChange={(e) => setShiftFee(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#112e32] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1a4349]"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </form>
      </section>

      {/* Centre Profile & Templates */}
      <form onSubmit={handleSaveSettings} className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xs space-y-5">
        <h2 className="text-base font-bold text-stone-900">Centre Profile & Phone Receipt Messages</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Centre Name</label>
            <input
              type="text"
              value={form.centre_name}
              onChange={(e) => setForm({ ...form, centre_name: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Currency Symbol</label>
            <input
              type="text"
              value={form.currency_symbol}
              onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Country Code (WhatsApp)</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={5}
              value={form.country_code}
              onChange={(e) => setForm({ ...form, country_code: e.target.value.replace(/\D/g, '').slice(0, 5) })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Receipt Prefix</label>
            <input
              type="text"
              value={form.receipt_prefix}
              onChange={(e) => setForm({ ...form, receipt_prefix: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Expiring Soon Alert (days)</label>
            <input
              type="number"
              min={0}
              max={60}
              value={form.expiring_soon_days}
              onChange={(e) => setForm({ ...form, expiring_soon_days: Number(e.target.value) })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2.5 self-end rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-800">
            <input
              type="checkbox"
              checked={form.auto_prompt_phone_receipt}
              onChange={(e) => setForm({ ...form, auto_prompt_phone_receipt: e.target.checked })}
              className="rounded border-stone-300 text-teal-700 focus:ring-teal-600"
            />
            Auto-open phone receipt after payment
          </label>
        </div>

        {/* Clean collapsible auto-fill tags legend */}
        <div className="rounded-xl border border-stone-200 bg-stone-50/80">
          <button
            type="button"
            onClick={() => setShowTags((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-stone-700 hover:text-stone-900"
          >
            <span>Need to customize messages? View auto-fill fields</span>
            {showTags ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
          {showTags && (
            <div className="grid grid-cols-2 gap-2 border-t border-stone-200 px-4 py-3 text-xs sm:grid-cols-5">
              {AUTO_FILL_TAGS.map((t) => (
                <div key={t.tag} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5">
                  <div className="font-semibold text-stone-800">{t.label}</div>
                  <code className="text-[11px] text-teal-700">{t.tag}</code>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Payment Receipt Message</label>
            <textarea
              rows={6}
              value={form.template_receipt}
              onChange={(e) => setForm({ ...form, template_receipt: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Expiring Soon Reminder</label>
            <textarea
              rows={6}
              value={form.template_expiring}
              onChange={(e) => setForm({ ...form, template_expiring: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Overdue / Expired Reminder</label>
            <textarea
              rows={5}
              value={form.template_overdue}
              onChange={(e) => setForm({ ...form, template_overdue: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Balance Due Reminder</label>
            <textarea
              rows={5}
              value={form.template_balance_due}
              onChange={(e) => setForm({ ...form, template_balance_due: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Admin PIN Lock (for phone / cloud hosting security) */}
      <form onSubmit={handleSavePin} className="rounded-2xl border border-stone-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
            <ShieldCheck className="h-5 w-5 text-teal-700" />
            Security — Admin PIN Lock
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              pinEnabled
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border border-stone-200 bg-stone-100 text-stone-600'
            }`}
          >
            {pinEnabled ? 'PIN Active' : 'No PIN Set'}
          </span>
        </div>
        <p className="text-xs text-stone-500">
          Recommended before hosting online or sharing your desk PC. When enabled, a PIN is required to view or edit student & payment data.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {pinEnabled && (
            <input
              type="password"
              inputMode="numeric"
              placeholder="Current PIN"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          )}
          <input
            type="password"
            inputMode="numeric"
            minLength={4}
            maxLength={12}
            placeholder={pinEnabled ? 'New PIN (4–12 digits)' : 'Set PIN (4–12 digits)'}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={newPin.length < 4}
              className="flex-1 rounded-lg bg-[#112e32] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a4349] disabled:bg-stone-300"
            >
              {pinEnabled ? 'Change PIN' : 'Enable PIN'}
            </button>
            {pinEnabled && (
              <button
                type="button"
                onClick={handleDisablePin}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
              >
                Disable
              </button>
            )}
          </div>
        </div>
        {pinError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {pinError}
          </div>
        )}
      </form>
    </div>
  );
}
