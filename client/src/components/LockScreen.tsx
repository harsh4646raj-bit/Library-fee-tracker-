import { useState, type FormEvent } from 'react';
import { BookOpen, Lock } from 'lucide-react';
import { api } from '../api';

interface LockScreenProps {
  onUnlocked: () => void;
}

export function LockScreen({ onUnlocked }: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.login(pin);
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect PIN');
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#112e32] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-md">
          <BookOpen className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-center text-xl font-bold text-stone-900">Library Fee Desk</h1>
        <p className="mt-1 text-center text-sm text-stone-500">Enter your Admin PIN to unlock</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="relative">
            <Lock className="absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              required
              minLength={4}
              maxLength={12}
              placeholder="Admin PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
              className="w-full rounded-xl border border-stone-300 py-2.5 pl-10 pr-3 text-center text-lg font-bold tracking-[0.3em] focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-center text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || pin.length < 4}
            className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:bg-stone-300"
          >
            {loading ? 'Unlocking…' : 'Unlock Desk'}
          </button>
        </form>
      </div>
    </div>
  );
}
