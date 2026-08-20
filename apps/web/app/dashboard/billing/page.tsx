'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatDate, formatTaka } from '@/lib/format';
import { CheckIcon } from '@/components/icons';

type Plan = 'free' | 'standard' | 'pro';

interface PlanState {
  plan: Plan;
  status: 'trial' | 'active' | 'expired';
  expiresAt: string | null;
  daysLeft: number | null;
  limits: { maxProducts: number; ai: boolean; aiMonthlyQuota: number; courierBooking: boolean };
  ai: { allowed: boolean; quota: number; used: number; remaining: number };
  readOnly: boolean;
  prices: Record<Plan, number>;
}

interface Payment {
  id: string;
  plan: Plan;
  months: number;
  amountPoisha: number;
  method: string;
  trxId: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string | null;
  createdAt: string;
}

const PLAN_FEATURES: Record<Plan, string[]> = {
  free: ['Storefront + QR trust layer', 'Up to 20 products', 'Manual orders'],
  standard: [
    'Everything in Free',
    'Unlimited products',
    'Courier booking (Steadfast, Pathao)',
    'Discounts, reports, fraud signals',
  ],
  pro: [
    'Everything in Standard',
    'Inbox assistant',
    'Listing generator',
    'Screenshot-to-order',
  ],
};

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

export default function BillingPage() {
  const { t } = useT();
  const [state, setState] = useState<PlanState | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    plan: 'pro' as Plan,
    months: '1',
    method: 'bkash',
    trxId: '',
    senderPhone: '',
  });

  const load = () => {
    api<PlanState>('/billing/plan')
      .then(setState)
      .catch((err) =>
        setError(err instanceof ApiError ? t(err.message) : t('Could not load the plan')),
      );
    api<Payment[]>('/billing/payments')
      .then(setPayments)
      .catch(() => setPayments([]));
  };

  useEffect(load, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api('/billing/payments', {
        method: 'POST',
        body: {
          plan: form.plan,
          months: parseInt(form.months, 10) || 1,
          method: form.method,
          trxId: form.trxId.trim(),
          senderPhone: form.senderPhone.trim() || undefined,
        },
      });
      setForm({ ...form, trxId: '', senderPhone: '' });
      setSaved(true);
      setTimeout(() => setSaved(false), 4000);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return <p className="py-12 text-center text-sm text-slate-500">{t('Loading…')}</p>;
  }

  const months = parseInt(form.months, 10) || 1;
  const total = (state.prices[form.plan] ?? 0) * months;

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-grotesk text-2xl font-bold">{t('Subscription')}</h1>
      <p className="mt-0.5 text-sm text-slate-500">
        {t('Pay with bKash or Nagad, then submit the transaction id — we activate it after checking.')}
      </p>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Current state */}
      <section
        className={`mt-5 rounded-2xl border p-5 shadow-sm ${
          state.readOnly ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-grotesk text-lg font-bold capitalize">{state.plan}</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              state.status === 'expired'
                ? 'bg-red-600 text-white'
                : state.status === 'trial'
                  ? 'bg-violet-100 text-violet-700'
                  : 'bg-green-100 text-green-700'
            }`}
          >
            {t(state.status)}
          </span>
          {state.daysLeft !== null && (
            <span className="text-sm text-slate-600">
              {state.status === 'expired'
                ? t('Expired')
                : `${state.daysLeft} ${t('days left')}`}
              {state.expiresAt ? ` · ${formatDate(state.expiresAt)}` : ''}
            </span>
          )}
        </div>

        {state.limits.ai && (
          <div className="mt-4">
            <div className="flex items-baseline justify-between text-xs text-slate-600">
              <span>{t('AI usage this period')}</span>
              <span className="font-semibold">
                {state.ai.used} / {state.ai.quota}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-blue-600"
                style={{
                  width: `${Math.min(100, state.ai.quota ? (state.ai.used / state.ai.quota) * 100 : 0)}%`,
                }}
              />
            </div>
          </div>
        )}

        {state.readOnly && (
          <p className="mt-3 text-sm font-semibold text-red-700">
            {t('Your shop is read-only until the subscription is renewed. Your data is safe.')}
          </p>
        )}
      </section>

      {/* Plans */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(['free', 'standard', 'pro'] as Plan[]).map((plan) => (
          <div
            key={plan}
            className={`rounded-2xl border p-5 ${
              state.plan === plan ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 bg-white'
            }`}
          >
            <p className="font-grotesk font-bold capitalize">{plan}</p>
            <p className="font-baloo mt-1 text-xl font-bold">
              {plan === 'free' ? t('Free') : `${formatTaka(state.prices[plan])}/${t('month')}`}
            </p>
            <ul className="mt-3 flex flex-col gap-1.5 text-[13px] text-slate-600">
              {PLAN_FEATURES[plan].map((f) => (
                <li key={f} className="flex gap-1.5">
                  <CheckIcon size={13} strokeWidth={3} stroke="#16a34a" className="mt-0.5 flex-none" />
                  {t(f)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Submit a payment */}
      <form onSubmit={submit} className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="font-grotesk font-semibold">{t('Submit a payment')}</p>
        {saved && (
          <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">
            {t('Received — we will activate your plan after checking the transaction.')}
          </p>
        )}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">{t('Plan')}</span>
            <select
              value={form.plan}
              onChange={(e) => setForm({ ...form, plan: e.target.value as Plan })}
              className={field}
            >
              <option value="standard">Standard</option>
              <option value="pro">Pro</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">{t('Months')}</span>
            <input
              type="number"
              min="1"
              max="24"
              value={form.months}
              onChange={(e) => setForm({ ...form, months: e.target.value })}
              className={field}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">{t('Paid with')}</span>
            <select
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
              className={field}
            >
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank">Bank</option>
              <option value="cash">Cash</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              {t('Transaction ID')}
            </span>
            <input
              required
              value={form.trxId}
              onChange={(e) => setForm({ ...form, trxId: e.target.value })}
              placeholder="e.g. BKX7H2K9QP"
              className={field}
            />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-4">
          <button
            type="submit"
            disabled={busy || !form.trxId.trim()}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Saving…') : t('Submit payment')}
          </button>
          <span className="text-sm text-slate-600">
            {t('Total')}: <strong className="font-baloo">{formatTaka(total)}</strong>
          </span>
        </div>
      </form>

      {/* History */}
      {payments && payments.length > 0 && (
        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="font-grotesk mb-3 font-semibold">{t('Payment history')}</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="font-mono text-xs">{p.trxId}</span>
                <span className="capitalize text-slate-600">
                  {p.plan} · {p.months} {t('months')}
                </span>
                <span className="font-baloo font-semibold">{formatTaka(p.amountPoisha)}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    p.status === 'approved'
                      ? 'bg-green-100 text-green-700'
                      : p.status === 'rejected'
                        ? 'bg-red-100 text-red-600'
                        : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {t(p.status)}
                </span>
                {p.reviewNote && <span className="text-xs text-slate-500">{p.reviewNote}</span>}
                <span className="ml-auto text-xs text-slate-400">{formatDate(p.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
