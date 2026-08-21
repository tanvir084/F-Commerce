'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatDate, formatTaka, takaInputToPoisha, toInt } from '@/lib/format';
import { CopyIcon, CheckIcon } from '@/components/icons';
import { copyText } from '@/lib/format';
import type { Product } from '@/lib/types';

interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'flat';
  value: number;
  minOrderPoisha: number;
  maxDiscountPoisha: number;
  categories: string[];
  productIds: string[];
  startsAt: string;
  endsAt: string;
  active: boolean;
  usageLimit: number;
  usageLimitPerPhone: number;
  usedCount: number;
  running: boolean;
}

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

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-xs font-medium text-slate-600';

const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const emptyForm = {
  code: '',
  type: 'percent' as 'percent' | 'flat',
  value: '10',
  minOrderTk: '',
  maxDiscountTk: '',
  categories: [] as string[],
  startsAt: today(),
  endsAt: inDays(7),
  usageLimit: '',
  usageLimitPerPhone: '1',
};

export default function CouponsPage() {
  const { t } = useT();
  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [alerts, setAlerts] = useState<StockAlert[] | null>(null);
  const [abandoned, setAbandoned] = useState<Abandoned[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [c, a, ab] = await Promise.all([
        api<Coupon[]>('/coupons'),
        api<StockAlert[]>('/stock-alerts'),
        api<Abandoned[]>('/abandoned'),
      ]);
      setCoupons(c);
      setAlerts(a);
      setAbandoned(ab);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not load'));
    }
  }, []);

  useEffect(() => {
    refresh();
    api<Product[]>('/products')
      .then(setProducts)
      .catch(() => {});
  }, [refresh]);

  const categories = [...new Set(products.map((p) => p.category))];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api('/coupons', {
        method: 'POST',
        body: {
          code: form.code.trim(),
          type: form.type,
          value:
            form.type === 'flat' ? takaInputToPoisha(form.value || '0') : toInt(form.value, 0),
          minOrderPoisha: takaInputToPoisha(form.minOrderTk || '0'),
          maxDiscountPoisha: takaInputToPoisha(form.maxDiscountTk || '0'),
          categories: form.categories,
          startsAt: form.startsAt,
          endsAt: form.endsAt,
          usageLimit: toInt(form.usageLimit, 0),
          usageLimitPerPhone: toInt(form.usageLimitPerPhone, 1),
        },
      });
      setForm(emptyForm);
      setShowForm(false);
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(c: Coupon) {
    try {
      await api(`/coupons/${c.id}`, { method: 'PATCH', body: { active: !c.active } });
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  async function remove(c: Coupon) {
    if (!confirm(`${t('Delete this coupon?')} — ${c.code}`)) return;
    try {
      await api(`/coupons/${c.id}`, { method: 'DELETE' });
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  async function markAbandonedHandled(id: string) {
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

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <h1 className="font-grotesk text-2xl font-bold">{t('Coupons')}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {t('Codes buyers type at checkout — unlike discounts, which apply to everyone.')}
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="flex-none rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-700"
        >
          {showForm ? t('Close') : t('+ New coupon')}
        </button>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {showForm && (
        <form
          onSubmit={submit}
          className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <label className="block">
              <span className={label}>{t('Code')}</span>
              <input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="EID-10"
                maxLength={24}
                className={`${field} uppercase`}
              />
            </label>
            <div>
              <span className={label}>{t('Discount type')}</span>
              <div className="flex overflow-hidden rounded-lg border border-slate-200 text-sm font-semibold">
                {(['percent', 'flat'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setForm({ ...form, type })}
                    className={`flex-1 py-2 ${
                      form.type === type ? 'bg-blue-600 text-white' : 'bg-white text-slate-500'
                    }`}
                  >
                    {type === 'percent' ? '%' : '৳'}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={label}>{form.type === 'percent' ? t('Percent off') : t('Taka off')}</span>
              <input
                required
                type="number"
                min="1"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                className={field}
              />
            </label>
            <label className="block">
              <span className={label}>{t('Minimum order (৳)')}</span>
              <input
                type="number"
                min="0"
                value={form.minOrderTk}
                onChange={(e) => setForm({ ...form, minOrderTk: e.target.value })}
                placeholder="0"
                className={field}
              />
            </label>

            {form.type === 'percent' && (
              <label className="block">
                <span className={label}>{t('Max discount (৳)')}</span>
                <input
                  type="number"
                  min="0"
                  value={form.maxDiscountTk}
                  onChange={(e) => setForm({ ...form, maxDiscountTk: e.target.value })}
                  placeholder={t('no cap')}
                  className={field}
                />
              </label>
            )}
            <label className="block">
              <span className={label}>{t('Starts')}</span>
              <input
                type="date"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                className={field}
              />
            </label>
            <label className="block">
              <span className={label}>{t('Ends')}</span>
              <input
                type="date"
                value={form.endsAt}
                onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                className={field}
              />
            </label>
            <label className="block">
              <span className={label}>{t('Total uses')}</span>
              <input
                type="number"
                min="0"
                value={form.usageLimit}
                onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                placeholder={t('unlimited')}
                className={field}
              />
            </label>
            <label className="block">
              <span className={label}>{t('Uses per buyer')}</span>
              <input
                type="number"
                min="0"
                value={form.usageLimitPerPhone}
                onChange={(e) => setForm({ ...form, usageLimitPerPhone: e.target.value })}
                className={field}
              />
            </label>
          </div>

          <div>
            <span className={label}>{t('Applies to — leave empty for all products')}</span>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => {
                const on = form.categories.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        categories: on
                          ? form.categories.filter((x) => x !== c)
                          : [...form.categories, c],
                      })
                    }
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                      on
                        ? 'border border-blue-200 bg-blue-50 text-blue-700'
                        : 'border border-slate-200 text-slate-500'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !form.code.trim()}
            className="self-start rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Saving…') : t('Create coupon')}
          </button>
        </form>
      )}

      {/* Coupon list */}
      <div className="flex flex-col gap-2.5">
        {coupons === null ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {t('Loading…')}
          </div>
        ) : coupons.length === 0 && !showForm ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            {t('No coupons yet — create a code to share on Facebook.')}
          </div>
        ) : (
          coupons.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <button
                onClick={async () => {
                  if (await copyText(c.code)) {
                    setCopied(c.id);
                    setTimeout(() => setCopied(null), 2000);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-sm font-bold text-white"
                title={t('Copy')}
              >
                {c.code}
                {copied === c.id ? (
                  <CheckIcon size={13} strokeWidth={3} stroke="#4ade80" />
                ) : (
                  <CopyIcon size={13} stroke="#ffffff" />
                )}
              </button>

              <span className="text-sm font-semibold">
                {c.type === 'percent' ? `${c.value}%` : formatTaka(c.value)} {t('off')}
              </span>

              <span className="text-xs text-slate-500">
                {c.categories.length ? c.categories.join(', ') : t('All products')}
                {c.minOrderPoisha > 0 && ` · ${t('min')} ${formatTaka(c.minOrderPoisha)}`}
                {' · '}
                {formatDate(c.startsAt)} → {formatDate(c.endsAt)}
              </span>

              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  c.running
                    ? 'bg-green-100 text-green-700'
                    : c.active
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-slate-100 text-slate-400'
                }`}
              >
                {c.running ? t('Running') : c.active ? t('Scheduled') : t('Off')}
              </span>

              <span className="text-xs font-medium text-slate-600">
                {t('Used')}: {c.usedCount}
                {c.usageLimit > 0 ? ` / ${c.usageLimit}` : ''}
              </span>

              <span className="ml-auto flex gap-3 text-sm font-medium">
                <button onClick={() => toggleActive(c)} className="text-blue-600 hover:underline">
                  {c.active ? t('Turn off') : t('Turn on')}
                </button>
                <button onClick={() => remove(c)} className="text-red-600 hover:underline">
                  {t('Delete')}
                </button>
              </span>
            </div>
          ))
        )}
      </div>

      {/* Abandoned checkouts */}
      <section className="mt-8">
        <h2 className="font-grotesk text-lg font-bold">{t('Almost ordered')}</h2>
        <p className="mt-0.5 mb-3 text-sm text-slate-500">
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
                  onClick={() => markAbandonedHandled(row.id)}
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
        <h2 className="font-grotesk text-lg font-bold">{t('Restock requests')}</h2>
        <p className="mt-0.5 mb-3 text-sm text-slate-500">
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
            {alerts.map((a) => (
              <li
                key={a.id}
                className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-3.5 text-sm shadow-sm ${
                  a.ready ? 'border-green-300 ring-1 ring-green-100' : 'border-slate-200'
                }`}
              >
                <span className="font-medium">{a.productName}</span>
                {a.ready && (
                  <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                    {t('Back in stock')}
                  </span>
                )}
                <a href={`tel:${a.phone}`} className="font-medium text-blue-600">
                  {a.phone}
                </a>
                {a.name && <span className="text-slate-500">{a.name}</span>}
                <span className="text-xs text-slate-400">{formatDate(a.createdAt)}</span>
                <button
                  onClick={() => markNotified(a.id)}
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
