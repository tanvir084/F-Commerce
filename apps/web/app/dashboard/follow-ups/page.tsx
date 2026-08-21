'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatDate, formatTaka } from '@/lib/format';
import { useShopEvents } from '@/lib/use-shop-events';

interface Abandoned {
  id: string;
  productId: string;
  productName: string;
  pricePoisha: number;
  inStock: boolean;
  phone: string;
  name: string | null;
  qty: number;
  startedAt: string;
}

interface StockAlert {
  id: string;
  productId: string;
  productName: string;
  ready: boolean;
  phone: string;
  name: string | null;
  createdAt: string;
}

/**
 * Everything that needs a phone call: buyers who nearly ordered, and buyers
 * waiting for a restock. Kept out of the Coupons page — this is daily work,
 * not configuration, and a seller should not have to go looking for it.
 */
export default function FollowUpsPage() {
  const { t } = useT();
  const [abandoned, setAbandoned] = useState<Abandoned[] | null>(null);
  const [alerts, setAlerts] = useState<StockAlert[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [ab, al] = await Promise.all([
        api<Abandoned[]>('/abandoned'),
        api<StockAlert[]>('/stock-alerts'),
      ]);
      setAbandoned(ab);
      setAlerts(al);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not load'));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // A checkout abandoned right now should show up without a reload.
  useShopEvents((type) => {
    if (type.startsWith('order')) refresh();
  });

  async function markHandled(id: string) {
    try {
      await api(`/abandoned/${id}/handled`, { method: 'POST' });
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  async function markNotified(id: string) {
    try {
      await api(`/stock-alerts/${id}/notified`, { method: 'POST' });
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  const readyAlerts = (alerts ?? []).filter((a) => a.ready);
  const waitingAlerts = (alerts ?? []).filter((a) => !a.ready);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-grotesk text-2xl font-bold">{t('Follow-ups')}</h1>
      <p className="mt-0.5 text-sm text-slate-500">
        {t('Buyers worth a phone call today — one call closes more of these than any message.')}
      </p>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Abandoned checkouts */}
      <section className="mt-6">
        <h2 className="font-grotesk flex items-center gap-2 text-lg font-bold">
          {t('Almost ordered')}
          {abandoned && abandoned.length > 0 && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
              {abandoned.length}
            </span>
          )}
        </h2>
        <p className="mb-3 mt-0.5 text-sm text-slate-500">
          {t('Buyers who filled the order form but did not finish — one phone call often closes these.')}
        </p>

        {abandoned === null ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {t('Loading…')}
          </p>
        ) : abandoned.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {t('Nobody left mid-order')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {abandoned.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-white p-3.5 text-sm shadow-sm"
              >
                <span className="font-medium">{row.productName}</span>
                <span className="text-slate-500">×{row.qty}</span>
                <span className="font-baloo font-semibold">{formatTaka(row.pricePoisha)}</span>
                <a href={`tel:${row.phone}`} className="font-medium text-blue-600">
                  {row.phone}
                </a>
                {row.name && <span className="text-slate-500">{row.name}</span>}
                {!row.inStock && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                    {t('Out of stock')}
                  </span>
                )}
                <span className="text-xs text-slate-400">{formatDate(row.startedAt)}</span>
                <button
                  onClick={() => markHandled(row.id)}
                  className="ml-auto rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {t('Mark as called')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Restock requests */}
      <section className="mt-8">
        <h2 className="font-grotesk flex items-center gap-2 text-lg font-bold">
          {t('Restock requests')}
          {readyAlerts.length > 0 && (
            <span className="rounded-full bg-green-600 px-2 py-0.5 text-[11px] font-bold text-white">
              {readyAlerts.length} {t('ready')}
            </span>
          )}
        </h2>
        <p className="mb-3 mt-0.5 text-sm text-slate-500">
          {t('Buyers who asked to be told when a sold-out product returns — call them when it is back.')}
        </p>

        {alerts === null ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {t('Loading…')}
          </p>
        ) : alerts.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {t('No restock requests')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {/* Back-in-stock first: those are the ones to act on now. */}
            {[...readyAlerts, ...waitingAlerts].map((row) => (
              <li
                key={row.id}
                className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-3.5 text-sm shadow-sm ${
                  row.ready ? 'border-green-300 ring-1 ring-green-100' : 'border-slate-200'
                }`}
              >
                <span className="font-medium">{row.productName}</span>
                {row.ready && (
                  <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                    {t('Back in stock')}
                  </span>
                )}
                <a href={`tel:${row.phone}`} className="font-medium text-blue-600">
                  {row.phone}
                </a>
                {row.name && <span className="text-slate-500">{row.name}</span>}
                <span className="text-xs text-slate-400">{formatDate(row.createdAt)}</span>
                <button
                  onClick={() => markNotified(row.id)}
                  className="ml-auto rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {t('Mark as told')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
