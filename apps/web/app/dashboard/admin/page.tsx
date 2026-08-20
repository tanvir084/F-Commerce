'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatDate, formatTaka } from '@/lib/format';

type Plan = 'free' | 'standard' | 'pro';

interface AdminShop {
  id: string;
  name: { bn: string; en: string };
  slug: string;
  contactPhone: string;
  plan: Plan;
  status: 'trial' | 'active' | 'expired';
  expiresAt: string | null;
  daysLeft: number | null;
  ai: { allowed: boolean; quota: number; used: number; remaining: number };
  otpLoginEnabled: boolean;
  createdAt: string;
}

interface AdminPayment {
  id: string;
  shopName: string;
  shopSlug: string;
  plan: Plan;
  months: number;
  amountPoisha: number;
  method: string;
  trxId: string;
  senderPhone: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  trial: 'bg-violet-100 text-violet-700',
  active: 'bg-green-100 text-green-700',
  expired: 'bg-red-100 text-red-600',
  pending: 'bg-amber-100 text-amber-700',
  approved: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-600',
};

/** Platform operator area — only reachable with the superadmin role. */
export default function AdminPage() {
  const { t } = useT();
  const [shops, setShops] = useState<AdminShop[] | null>(null);
  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);

  const load = useCallback(async (q: string) => {
    try {
      const [s, p] = await Promise.all([
        api<AdminShop[]>(`/admin/shops${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`),
        api<AdminPayment[]>('/admin/payments'),
      ]);
      setShops(s);
      setPayments(p);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setDenied(true);
        return;
      }
      setError(err instanceof ApiError ? t(err.message) : t('Could not load'));
    }
  }, []);

  useEffect(() => {
    void load(query);
  }, [load]);

  async function review(id: string, status: 'approved' | 'rejected') {
    const note =
      status === 'rejected' ? prompt(t('Why is this payment rejected?')) ?? '' : undefined;
    try {
      await api(`/admin/payments/${id}/review`, { method: 'POST', body: { status, note } });
      await load(query);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  async function patchShop(id: string, body: Record<string, unknown>) {
    try {
      await api(`/admin/shops/${id}`, { method: 'PATCH', body });
      await load(query);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  if (denied) {
    return (
      <p className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        {t('This area is for the platform administrator only.')}
      </p>
    );
  }

  const pending = (payments ?? []).filter((p) => p.status === 'pending');

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-grotesk text-2xl font-bold">{t('Platform admin')}</h1>
      <p className="mt-0.5 text-sm text-slate-500">
        {t('Every shop, subscription and payment across the platform.')}
      </p>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Payment queue */}
      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="font-grotesk mb-3 font-semibold">
          {t('Payments awaiting review')}{' '}
          {pending.length > 0 && (
            <span className="ml-1 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
              {pending.length}
            </span>
          )}
        </p>
        {payments === null ? (
          <p className="py-6 text-center text-sm text-slate-500">{t('Loading…')}</p>
        ) : pending.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">{t('Nothing to review')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="font-semibold">{p.shopName}</span>
                <span className="font-grotesk text-xs text-slate-400">/{p.shopSlug}</span>
                <span className="capitalize text-slate-600">
                  {p.plan} · {p.months} {t('months')}
                </span>
                <span className="font-baloo font-bold">{formatTaka(p.amountPoisha)}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs">
                  {p.method}: {p.trxId}
                </span>
                {p.senderPhone && <span className="text-xs text-slate-500">{p.senderPhone}</span>}
                <span className="ml-auto flex gap-2">
                  <button
                    onClick={() => review(p.id, 'approved')}
                    className="rounded-lg bg-green-600 px-3 py-1 text-xs font-semibold text-white hover:bg-green-700"
                  >
                    {t('Approve')}
                  </button>
                  <button
                    onClick={() => review(p.id, 'rejected')}
                    className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                  >
                    {t('Reject')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Shops */}
      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-grotesk font-semibold">{t('Shops')}</p>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(query)}
            placeholder={t('Search shop name or slug…')}
            className="w-60 rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        {shops === null ? (
          <p className="py-6 text-center text-sm text-slate-500">{t('Loading…')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="font-grotesk text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="py-2 pr-4">{t('Shop')}</th>
                  <th className="py-2 pr-4">{t('Plan')}</th>
                  <th className="py-2 pr-4">{t('Expires')}</th>
                  <th className="py-2 pr-4">{t('AI usage')}</th>
                  <th className="py-2 pr-4">OTP</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shops.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4">
                      <span className="font-medium">{s.name.en}</span>
                      <span className="font-grotesk block text-[11px] text-slate-400">
                        /{s.slug} · {s.contactPhone}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">
                      <select
                        value={s.plan}
                        onChange={(e) => patchShop(s.id, { plan: e.target.value })}
                        className="rounded-md border border-slate-200 px-2 py-1 text-xs capitalize"
                      >
                        <option value="free">free</option>
                        <option value="standard">standard</option>
                        <option value="pro">pro</option>
                      </select>
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLES[s.status]}`}
                      >
                        {t(s.status)}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {s.expiresAt ? formatDate(s.expiresAt) : '—'}
                      {s.daysLeft !== null && (
                        <span className="block text-[11px] text-slate-400">
                          {s.daysLeft} {t('days left')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {s.ai.used} / {s.ai.quota}
                    </td>
                    <td className="py-2.5 pr-4">
                      <button
                        onClick={() => patchShop(s.id, { otpLoginEnabled: !s.otpLoginEnabled })}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          s.otpLoginEnabled
                            ? 'bg-green-100 text-green-700'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        {s.otpLoginEnabled ? t('On') : t('Off')}
                      </button>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => patchShop(s.id, { addMonths: 1 })}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        +1 {t('month')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
