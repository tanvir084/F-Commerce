'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatTaka, toBengaliDigits } from '@/lib/format';

interface Margin {
  revenuePoisha: number;
  coveredPoisha: number;
  costPoisha: number;
  profitPoisha: number;
  marginPercent: number | null;
  coveragePercent: number;
}

interface Summary {
  tiles: {
    todayPoisha: number;
    todayOrders: number;
    monthPoisha: number;
    monthOrders: number;
    monthDeltaPercent: number | null;
    monthReturns: number;
    codPendingPoisha: number;
    codPendingCount: number;
    codOwedPoisha?: number;
    codOwedCount?: number;
    codOwedOldestDays?: number;
  };
  profit: { today: Margin; month: Margin };
  weeks: Array<{ weekStart: string; newPoisha: number; usedPoisha: number }>;
  bestSellers: Array<{
    name: string;
    qty: number;
    revenuePoisha: number;
    profitPoisha: number | null;
    marginPercent: number | null;
  }>;
  mostProfitable: Array<{
    name: string;
    qty: number;
    revenuePoisha: number;
    profitPoisha: number | null;
    marginPercent: number | null;
  }>;
  unanswered: Array<{ question: string; count: number }>;
  expenses?: {
    monthPoisha: number;
    byCategory: Array<{ category: string; amountPoisha: number }>;
    netProfitPoisha: number | null;
  };
  delivery?: {
    windowDays: number;
    decided: number;
    successPercent: number | null;
    returned: number;
    rtoCostPoisha: number;
    byCourier: DeliveryRow[];
    byDistrict: DeliveryRow[];
  };
}

interface DeliveryRow {
  key: string;
  delivered: number;
  returned: number;
  total: number;
  successPercent: number;
}

// Chart palette validated for CVD safety (#2563eb + #d97706 on white).
const NEW_COLOR = '#2563eb';
const USED_COLOR = '#d97706';

const PLOT = { width: 760, height: 210, left: 52, bottom: 26, gap: 2 };

function weekLabel(iso: string): string {
  const d = new Date(iso);
  return toBengaliDigits(`${d.getDate()}/${d.getMonth() + 1}`);
}

export default function ReportsPage() {
  const { t, lang } = useT();
  /** "৫টি order" in Bengali, "5 orders" in English. */
  const count = (n: number, oneWord: string, manyWord = `${oneWord}s`) =>
    lang === 'bn'
      ? `${toBengaliDigits(n)}টি ${oneWord}`
      : `${n} ${n === 1 ? oneWord : manyWord}`;
  const num = (n: number) => (lang === 'bn' ? toBengaliDigits(n) : String(n));
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Summary>('/analytics/summary')
      .then(setSummary)
      .catch(() => setError(t('Could not load the report')));
  }, []);

  if (error) {
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  }
  if (!summary) {
    return <p className="py-12 text-center text-sm text-slate-500">{t('Loading…')}</p>;
  }

  // Defaults keep the page alive if an older API build omits a field.
  const {
    tiles,
    profit,
    weeks = [],
    bestSellers = [],
    mostProfitable = [],
    unanswered = [],
    delivery,
    expenses,
  } = summary;
  const maxWeek = Math.max(1, ...weeks.map((w) => w.newPoisha + w.usedPoisha));
  const plotH = PLOT.height - PLOT.bottom;
  const barW = Math.floor((PLOT.width - PLOT.left - 10) / weeks.length) - 24;
  const maxSeller = Math.max(1, ...bestSellers.map((b) => b.revenuePoisha));
  const hasData = weeks.some((w) => w.newPoisha + w.usedPoisha > 0);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="font-grotesk text-2xl font-bold">{t('Sales report')}</h1>
        <p className="mt-0.5 text-sm text-slate-500">{t('Based on orders from the last 90 days')}</p>
      </div>

      {/* Stat tiles */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label={t('Sales today')}
          value={formatTaka(tiles.todayPoisha)}
          sub={count(tiles.todayOrders, 'order')}
        />
        <Tile
          label={t('This month')}
          value={formatTaka(tiles.monthPoisha)}
          sub={
            tiles.monthDeltaPercent === null
              ? count(tiles.monthOrders, 'order')
              : tiles.monthDeltaPercent >= 0
                ? `${num(tiles.monthDeltaPercent)}% ${t('more than last month')}`
                : `${num(-tiles.monthDeltaPercent)}% ${t('less than last month')}`
          }
          subClass={
            tiles.monthDeltaPercent === null
              ? undefined
              : tiles.monthDeltaPercent >= 0
                ? 'text-green-700'
                : 'text-red-600'
          }
        />
        <Tile
          label={t('Orders (this month)')}
          value={num(tiles.monthOrders)}
          sub={count(tiles.monthReturns, 'return')}
        />
        <Tile
          label={t('COD pending')}
          value={formatTaka(tiles.codPendingPoisha)}
          valueClass="text-amber-700"
          sub={`${count(tiles.codPendingCount, 'parcel')} ${t('on the way')}`}
        />
        {/* Delivered but unsettled — the buyer has paid, the courier has not
            passed it on. Previously this money simply vanished from the
            report the moment an order was marked delivered. */}
        <Tile
          label={t('Courier owes you')}
          value={formatTaka(tiles.codOwedPoisha ?? 0)}
          valueClass={
            (tiles.codOwedOldestDays ?? 0) >= 10 ? 'text-red-600' : 'text-slate-900'
          }
          sub={
            (tiles.codOwedCount ?? 0) === 0
              ? t('all settled')
              : `${count(tiles.codOwedCount ?? 0, 'parcel')} · ${t('oldest')} ${num(tiles.codOwedOldestDays ?? 0)}${t('d')}`
          }
        />
      </div>

      {/* Profit — only as trustworthy as the buy prices behind it */}
      {profit && (
        <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <span className="text-sm font-semibold">{t('Profit this month')}</span>
            {profit.month.coveragePercent < 100 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                {t('Based on')} {num(profit.month.coveragePercent)}%{' '}
                {t('of sales — add buy prices for the rest')}
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div>
              <p className="text-xs text-slate-500">{t('Sales counted')}</p>
              <p className="font-baloo text-lg font-bold">
                {formatTaka(profit.month.coveredPoisha)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t('Cost')}</p>
              <p className="font-baloo text-lg font-bold text-slate-600">
                {formatTaka(profit.month.costPoisha)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t('Profit')}</p>
              <p
                className={`font-baloo text-lg font-bold ${
                  profit.month.profitPoisha >= 0 ? 'text-green-700' : 'text-red-600'
                }`}
              >
                {formatTaka(profit.month.profitPoisha)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t('Margin')}</p>
              <p className="font-baloo text-lg font-bold">
                {profit.month.marginPercent === null
                  ? '—'
                  : `${num(profit.month.marginPercent)}%`}
              </p>
            </div>
          </div>

          {profit.month.coveragePercent === 0 && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
              {t('No buy prices recorded yet — add them on a product to see real profit.')}
            </p>
          )}

          {/* Running costs turn gross margin into money actually kept. */}
          {expenses && expenses.monthPoisha > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">{t('After running costs')}</span>
                <span className="text-xs text-slate-500">
                  −{formatTaka(expenses.monthPoisha)}{' '}
                  {expenses.byCategory
                    .slice(0, 3)
                    .map((c) => `${t(c.category)} ${formatTaka(c.amountPoisha)}`)
                    .join(' · ')}
                </span>
              </div>
              <p
                className={`font-baloo text-2xl font-bold ${
                  (expenses.netProfitPoisha ?? 0) >= 0 ? 'text-green-700' : 'text-red-600'
                }`}
              >
                {expenses.netProfitPoisha === null
                  ? '—'
                  : formatTaka(expenses.netProfitPoisha)}
              </p>
              {expenses.netProfitPoisha === null && (
                <p className="text-[12px] text-slate-500">
                  {t('Add buy prices to see profit after costs.')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Weekly chart */}
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-sm font-semibold">{t('Weekly sales')}</span>
          <span className="flex gap-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: NEW_COLOR }} />
              {t('New')}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: USED_COLOR }} />
              {t('Pre-owned')}
            </span>
          </span>
        </div>
        {!hasData ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {t('No orders yet — the chart appears once you add your first order.')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <svg width={PLOT.width} height={PLOT.height} className="max-w-full">
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <g key={f}>
                  <line
                    x1={PLOT.left}
                    x2={PLOT.width - 4}
                    y1={plotH - plotH * f}
                    y2={plotH - plotH * f}
                    stroke="#f1f5f9"
                  />
                  <text x={PLOT.left - 6} y={plotH - plotH * f + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                    {formatTaka(Math.round((maxWeek * f) / 100) * 100)}
                  </text>
                </g>
              ))}
              <line x1={PLOT.left} x2={PLOT.width - 4} y1={plotH} y2={plotH} stroke="#e2e8f0" />
              {weeks.map((w, i) => {
                const x = PLOT.left + 12 + i * (barW + 24);
                const newH = Math.round((w.newPoisha / maxWeek) * (plotH - 8));
                const usedH = Math.round((w.usedPoisha / maxWeek) * (plotH - 8));
                const total = w.newPoisha + w.usedPoisha;
                return (
                  <g key={w.weekStart}>
                    <title>
                      {`${weekLabel(w.weekStart)} সপ্তাহ — মোট ${formatTaka(total)} (নতুন ${formatTaka(w.newPoisha)}, used ${formatTaka(w.usedPoisha)})`}
                    </title>
                    {newH > 0 && (
                      <rect x={x} y={plotH - newH} width={barW} height={newH} rx="3" fill={NEW_COLOR} />
                    )}
                    {usedH > 0 && (
                      <rect
                        x={x}
                        y={plotH - newH - PLOT.gap - usedH}
                        width={barW}
                        height={usedH}
                        rx="3"
                        fill={USED_COLOR}
                      />
                    )}
                    <text x={x + barW / 2} y={PLOT.height - 8} textAnchor="middle" fontSize="10" fill="#64748b">
                      {weekLabel(w.weekStart)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Best sellers */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="mb-3 text-sm font-semibold">{t('Best sellers (90 days)')}</p>
          {bestSellers.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">{t('No sales yet.')}</p>
          ) : (
            <div className="flex flex-col gap-2.5 text-xs">
              {bestSellers.map((b) => (
                <div key={b.name} className="flex items-center gap-2.5">
                  <span className="w-40 flex-none truncate text-slate-700">
                    {b.name} ({num(b.qty)})
                  </span>
                  <span
                    className="h-3.5 rounded-r"
                    style={{
                      background: NEW_COLOR,
                      width: `${Math.max(4, (b.revenuePoisha / maxSeller) * 100)}%`,
                      maxWidth: '55%',
                    }}
                  />
                  <span className="font-semibold text-slate-900">{formatTaka(b.revenuePoisha)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Most profitable */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="mb-3 text-sm font-semibold">{t('Most profitable (90 days)')}</p>
          {mostProfitable.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              {t('Add buy prices to see which products actually make money.')}
            </p>
          ) : (
            <div className="flex flex-col gap-2.5 text-xs">
              {mostProfitable.map((p) => (
                <div key={p.name} className="flex items-center gap-2.5">
                  <span className="w-40 flex-none truncate text-slate-700">{p.name}</span>
                  <span className="font-semibold text-green-700">
                    {formatTaka(p.profitPoisha ?? 0)}
                  </span>
                  {p.marginPercent !== null && (
                    <span className="text-slate-400">({num(p.marginPercent)}%)</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Delivery success — where parcels come back, and what that costs */}
        {delivery && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{t('Delivery success (90 days)')}</p>
                <p className="text-[11px] text-slate-400">
                  {t('Counted from your own delivered / returned marks on courier orders.')}
                </p>
              </div>
              {delivery.decided > 0 && (
                <p className="text-xs text-slate-600">
                  <span className="font-baloo text-lg font-bold text-slate-900">
                    {num(delivery.successPercent ?? 0)}%
                  </span>{' '}
                  {t('delivered')} · {num(delivery.returned)} {t('returned')} ·{' '}
                  <span className="font-semibold text-red-700">
                    {formatTaka(delivery.rtoCostPoisha)} {t('lost to return fees')}
                  </span>
                </p>
              )}
            </div>
            {delivery.decided === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                {t('Mark courier orders delivered or returned and this fills in by courier and by district.')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <DeliveryTable title={t('By courier')} rows={delivery.byCourier} num={num} t={t} />
                <DeliveryTable title={t('By district')} rows={delivery.byDistrict} num={num} t={t} />
              </div>
            )}
          </div>
        )}

        {/* Unanswered questions */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold">{t('What buyers asked for — but you did not stock')}</p>
          <p className="mb-3 text-[11px] text-slate-400">
            {t('Unanswered assistant questions (30 days) — a sourcing signal')}
          </p>
          {unanswered.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">{t('Every question was answered')}</p>
          ) : (
            <div className="flex flex-col gap-2 text-[13px]">
              {unanswered.map((u) => (
                <div
                  key={u.question}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2"
                >
                  <span className="truncate">{u.question}</span>
                  <span className="flex-none rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                    {toBengaliDigits(u.count)} বার
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  valueClass,
  subClass,
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
  subClass?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`font-baloo text-[24px] font-bold leading-8 ${valueClass ?? ''}`}>{value}</p>
      <p className={`text-[11px] ${subClass ?? 'text-slate-400'}`}>{sub}</p>
    </div>
  );
}

/**
 * One dimension of delivery outcomes. The bar is the success share; the
 * colour says at a glance whether this courier/district is a problem.
 */
function DeliveryTable({
  title,
  rows,
  num,
  t,
}: {
  title: string;
  rows: DeliveryRow[];
  num: (n: number) => string;
  t: (s: string) => string;
}) {
  const color = (pct: number) => (pct >= 85 ? '#16a34a' : pct >= 70 ? '#d97706' : '#dc2626');
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-400">{t('Nothing recorded yet.')}</p>
      ) : (
        <div className="flex flex-col gap-2 text-xs">
          {rows.map((r) => (
            <div key={r.key} className="flex items-center gap-2.5">
              <span className="w-28 flex-none truncate capitalize text-slate-700">{r.key}</span>
              <span className="relative h-3.5 flex-1 overflow-hidden rounded bg-slate-100">
                <span
                  className="absolute inset-y-0 left-0 rounded"
                  style={{ width: `${r.successPercent}%`, background: color(r.successPercent) }}
                />
              </span>
              <span className="w-10 text-right font-semibold" style={{ color: color(r.successPercent) }}>
                {num(r.successPercent)}%
              </span>
              <span className="w-20 text-right text-slate-500">
                {num(r.delivered)}/{num(r.total)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
