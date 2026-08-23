'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatDate, formatTaka, poishaToTakaInput, takaInputToPoisha } from '@/lib/format';
import { useShopEvents } from '@/lib/use-shop-events';
import { TruckIcon } from '@/components/icons';

interface Receivable {
  id: string;
  buyerName: string;
  buyerPhone: string;
  courier: string | null;
  codDuePoisha: number;
  deliveredAt: string | null;
  waitingDays: number;
  district: string | null;
}

interface Receivables {
  totalOwedPoisha: number;
  parcels: number;
  byCourier: Array<{
    courier: string;
    parcels: number;
    owedPoisha: number;
    oldestDays: number;
  }>;
  orders: Receivable[];
}

/** Past this, a weekly-settling courier is genuinely late. */
const LATE_DAYS = 10;

/**
 * COD reconciliation. A delivered parcel is not paid money — the courier
 * collected the cash and holds it until the next settlement, minus its fee.
 * This is the screen a seller opens when that payout lands.
 */
export default function CodPage() {
  const { t } = useT();
  const [data, setData] = useState<Receivables | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [courierFilter, setCourierFilter] = useState('');
  // Per-order amount the seller types in as they tick the payout off.
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Receivables>('/orders/cod/receivables'));
    } catch {
      setError(t('Could not load orders'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useShopEvents((type) => {
    if (type.startsWith('order')) load();
  });

  async function settle(order: Receivable) {
    const typed = amounts[order.id];
    // Default to the full amount: most settlements are exact, and the fee
    // is deducted per-payout rather than per-parcel by some couriers.
    const amountPoisha =
      typed?.trim() ? takaInputToPoisha(typed) : order.codDuePoisha;
    setBusyId(order.id);
    setError(null);
    try {
      await api(`/orders/${order.id}/cod-payout`, {
        method: 'POST',
        body: { amountPoisha },
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data) {
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  }
  if (!data) {
    return <p className="py-12 text-center text-sm text-gray-500">{t('Loading…')}</p>;
  }

  const rows = courierFilter
    ? data.orders.filter((o) => (o.courier ?? '').toLowerCase() === courierFilter)
    : data.orders;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="font-grotesk text-2xl font-bold">{t('COD to collect')}</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {t('Parcels the buyer paid for and the courier still owes you. Tick them off when a settlement lands.')}
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs uppercase tracking-wide text-slate-500">{t('Total owed')}</p>
        <p className="font-baloo text-3xl font-bold text-amber-700">
          {formatTaka(data.totalOwedPoisha)}
        </p>
        <p className="mt-0.5 text-sm text-slate-500">
          {data.parcels} {t('parcels')}
        </p>

        {data.byCourier.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {data.byCourier.map((c) => (
              <button
                key={c.courier}
                onClick={() => setCourierFilter(courierFilter === c.courier ? '' : c.courier)}
                className={`rounded-xl border px-3.5 py-2 text-left text-xs ${
                  courierFilter === c.courier
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <span className="block font-semibold capitalize">{c.courier}</span>
                <span className="font-baloo text-sm font-bold">{formatTaka(c.owedPoisha)}</span>
                <span
                  className={`ml-1.5 ${
                    c.oldestDays >= LATE_DAYS
                      ? 'font-bold text-red-500'
                      : courierFilter === c.courier
                        ? 'text-slate-300'
                        : 'text-slate-400'
                  }`}
                >
                  {c.parcels} · {c.oldestDays}
                  {t('d')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-green-700">{t('Nothing outstanding ✓')}</p>
          <p className="mt-1 text-sm text-slate-500">
            {t('Every delivered parcel has been settled.')}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {rows.map((o) => (
            <div
              key={o.id}
              className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-4 shadow-sm ${
                o.waitingDays >= LATE_DAYS ? 'border-red-200' : 'border-slate-200'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {o.buyerName}
                  <span className="text-sm font-normal text-slate-500">{o.buyerPhone}</span>
                  {o.courier && (
                    <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                      <TruckIcon size={11} stroke="#64748b" />
                      {o.courier}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  {t('Delivered')} {formatDate(o.deliveredAt)}
                  {' · '}
                  <span className={o.waitingDays >= LATE_DAYS ? 'font-bold text-red-600' : ''}>
                    {o.waitingDays} {t('days waiting')}
                  </span>
                  {o.district ? ` · ${o.district}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-baloo text-lg font-bold text-amber-700">
                  {formatTaka(o.codDuePoisha)}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amounts[o.id] ?? ''}
                  onChange={(e) => setAmounts((a) => ({ ...a, [o.id]: e.target.value }))}
                  placeholder={poishaToTakaInput(o.codDuePoisha)}
                  title={t('Amount actually received, if the courier deducted a fee')}
                  className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
                />
                <button
                  disabled={busyId === o.id}
                  onClick={() => settle(o)}
                  className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  {busyId === o.id ? t('Saving…') : t('Received')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
