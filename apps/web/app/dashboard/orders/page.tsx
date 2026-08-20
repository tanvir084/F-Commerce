'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api';
import { formatTaka, takaInputToPoisha } from '@/lib/format';
import type { Product } from '@/lib/types';

type OrderStatus = 'requested' | 'pending' | 'shipped' | 'delivered' | 'returned' | 'cancelled';

interface Order {
  id: string;
  buyerName: string;
  buyerPhone: string;
  address: string | null;
  channel: 'courier' | 'pickup';
  items: Array<{ productId: string; name: string; unitPricePoisha: number; qty: number }>;
  subtotalPoisha: number;
  courierPoisha: number;
  advancePoisha: number;
  codDuePoisha: number;
  status: OrderStatus;
  source: 'dashboard' | 'storefront';
  trackingNote: string | null;
  createdAt: string;
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  requested: 'bg-violet-100 text-violet-700',
  pending: 'bg-amber-100 text-amber-700',
  shipped: 'bg-blue-100 text-blue-700',
  delivered: 'bg-green-100 text-green-700',
  returned: 'bg-red-100 text-red-600',
  cancelled: 'bg-slate-100 text-slate-500',
};

// Requested orders get dedicated Confirm/Reject buttons instead.
const NEXT_ACTIONS: Record<OrderStatus, OrderStatus[]> = {
  requested: [],
  pending: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'returned', 'cancelled'],
  delivered: ['returned'],
  returned: [],
  cancelled: [],
};

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-xs font-medium text-slate-600';

interface FormLine {
  productId: string;
  qty: string;
}

export default function OrdersPage() {
  const { t } = useT();
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [filter, setFilter] = useState<'' | OrderStatus>('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'cod-desc'>('newest');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [channel, setChannel] = useState<'courier' | 'pickup'>('courier');
  const [lines, setLines] = useState<FormLine[]>([{ productId: '', qty: '1' }]);
  const [courierTk, setCourierTk] = useState('');
  const [advanceTk, setAdvanceTk] = useState('');

  const refresh = useCallback(async (status: '' | OrderStatus) => {
    try {
      setOrders(await api<Order[]>(`/orders${status ? `?status=${status}` : ''}`));
    } catch {
      setError(t('Could not load orders'));
    }
  }, []);

  useEffect(() => {
    refresh(filter);
    api<Product[]>('/products').then(setProducts).catch(() => {});
  }, [filter, refresh]);

  const shownOrders = orders
    .filter((o) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        o.buyerName.toLowerCase().includes(q) || o.buyerPhone.includes(q)
      );
    })
    .sort((a, b) => {
      switch (sort) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'cod-desc':
          return b.codDuePoisha - a.codDuePoisha;
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });

  const subtotal = lines.reduce((sum, line) => {
    const p = products.find((x) => x.id === line.productId);
    return sum + (p ? p.pricePoisha * (parseInt(line.qty, 10) || 0) : 0);
  }, 0);
  const codDue =
    subtotal +
    takaInputToPoisha(courierTk || '0') -
    takaInputToPoisha(advanceTk || '0');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api('/orders', {
        method: 'POST',
        body: {
          buyerName: buyerName.trim(),
          buyerPhone: buyerPhone.trim(),
          address: address.trim() || undefined,
          channel,
          items: lines
            .filter((l) => l.productId)
            .map((l) => ({ productId: l.productId, qty: parseInt(l.qty, 10) || 1 })),
          courierPoisha: takaInputToPoisha(courierTk || '0'),
          advancePoisha: takaInputToPoisha(advanceTk || '0'),
        },
      });
      setBuyerName('');
      setBuyerPhone('');
      setAddress('');
      setLines([{ productId: '', qty: '1' }]);
      setCourierTk('');
      setAdvanceTk('');
      setShowForm(false);
      refresh(filter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not create the order'));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(order: Order, status: OrderStatus) {
    // Rejecting a request never touched stock; confirming one takes it off the shelf.
    if (order.status === 'requested') {
      if (status === 'cancelled' && !confirm('Reject this order request?')) return;
      if (status === 'pending' && !confirm('Confirm this order? Stock কমে যাবে shelf থেকে।'))
        return;
    } else if (
      (status === 'cancelled' || status === 'returned') &&
      !confirm(`Mark order as ${status}? Stock ফেরত যাবে shelf-এ।`)
    ) {
      return;
    }
    try {
      await api(`/orders/${order.id}`, { method: 'PATCH', body: { status } });
      refresh(filter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not update the order'));
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="font-grotesk text-2xl font-bold">{t('Orders')}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Chat থেকে order — কয়েক tap-এ। দাম আজকের (ছাড় সহ) rate-এ snapshot হয়।
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-700"
        >
          {showForm ? t('Close') : t('+ New order')}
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block">
              <span className={label}>{t('Buyer name')}</span>
              <input required value={buyerName} onChange={(e) => setBuyerName(e.target.value)} className={field} />
            </label>
            <label className="block">
              <span className={label}>{t('Phone')}</span>
              <input required value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} placeholder="01XXXXXXXXX" className={field} />
            </label>
            <div>
              <span className={label}>Channel</span>
              <div className="flex overflow-hidden rounded-lg border border-slate-200 text-sm font-semibold">
                {(['courier', 'pickup'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setChannel(c)}
                    className={`flex-1 py-2 capitalize ${channel === c ? 'bg-blue-600 text-white' : 'bg-white text-slate-500'}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            {channel === 'courier' && (
              <label className="block sm:col-span-3">
                <span className={label}>{t('Address')}</span>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className={field} />
              </label>
            )}
          </div>

          <div>
            <span className={label}>{t('Items')}</span>
            <div className="flex flex-col gap-2">
              {lines.map((line, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    required
                    value={line.productId}
                    onChange={(e) =>
                      setLines((ls) => ls.map((l, j) => (j === i ? { ...l, productId: e.target.value } : l)))
                    }
                    className={field}
                  >
                    <option value="">{t('Pick a product…')}</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatTaka(p.pricePoisha)} (stock {p.stock})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={line.qty}
                    onChange={(e) =>
                      setLines((ls) => ls.map((l, j) => (j === i ? { ...l, qty: e.target.value } : l)))
                    }
                    className={`${field} w-20 flex-none`}
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                      className="flex-none rounded-md px-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLines((ls) => [...ls, { productId: '', qty: '1' }])}
              className="mt-2 text-sm font-medium text-blue-600 hover:underline"
            >
              {t('+ Add item')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <label className="block">
              <span className={label}>{t('Courier charge (৳)')}</span>
              <input type="number" min="0" step="0.01" value={courierTk} onChange={(e) => setCourierTk(e.target.value)} className={field} />
            </label>
            <label className="block">
              <span className={label}>{t('Advance paid (৳)')}</span>
              <input type="number" min="0" step="0.01" value={advanceTk} onChange={(e) => setAdvanceTk(e.target.value)} className={field} />
            </label>
            <div className="flex flex-col justify-end text-sm">
              <span className="text-xs text-slate-500">{t('Subtotal')}</span>
              <span className="font-baloo text-lg font-bold">{formatTaka(subtotal)}</span>
            </div>
            <div className="flex flex-col justify-end text-sm">
              <span className="text-xs text-slate-500">{t('COD due')}</span>
              <span className="font-baloo text-lg font-bold text-amber-700">
                {formatTaka(Math.max(0, codDue))}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || subtotal === 0}
            className="self-start rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Saving…') : t('Create order')}
          </button>
        </form>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Search buyer name or phone…')}
          className="w-60 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="newest">{t('Newest first')}</option>
          <option value="oldest">{t('Oldest first')}</option>
          <option value="cod-desc">{t('Highest COD first')}</option>
        </select>
      </div>

      <div className="mb-3 flex gap-1.5">
        {(['', 'requested', 'pending', 'shipped', 'delivered', 'returned', 'cancelled'] as const).map((s) => (
          <button
            key={s || 'all'}
            onClick={() => setFilter(s)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
              filter === s ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-500'
            }`}
          >
            {s ? s : t('All')}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        {shownOrders.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            কোনো order নেই।
          </div>
        )}
        {shownOrders.map((o) => (
          <div
            key={o.id}
            className={`rounded-2xl border bg-white p-4 shadow-sm ${
              o.status === 'requested' ? 'border-violet-300 ring-1 ring-violet-200' : 'border-slate-200'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {o.buyerName}
                  <a href={`tel:${o.buyerPhone}`} className="text-sm font-medium text-blue-600">
                    {o.buyerPhone}
                  </a>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold capitalize ${STATUS_STYLES[o.status]}`}>
                    {o.status}
                  </span>
                  {o.source === 'storefront' && (
                    <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-600">
                      🌐 storefront
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400 capitalize">{o.channel}</span>
                </p>
                {o.status === 'requested' && o.address && (
                  <p className="mt-1 text-[13px] text-slate-600">📍 {o.address}</p>
                )}
                <p className="mt-1 text-[13px] text-slate-600">
                  {o.items.map((i) => `${i.name} ×${i.qty}`).join(' · ')}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Subtotal {formatTaka(o.subtotalPoisha)}
                  {o.courierPoisha > 0 && <> · courier {formatTaka(o.courierPoisha)}</>}
                  {o.advancePoisha > 0 && <> · advance {formatTaka(o.advancePoisha)}</>}
                  {' · '}
                  <strong className="text-amber-700">COD {formatTaka(o.codDuePoisha)}</strong>
                  {' · '}
                  {new Date(o.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex flex-none flex-col items-end gap-1.5">
                {o.status === 'requested' && (
                  <>
                    <button
                      onClick={() => setStatus(o, 'pending')}
                      className="rounded-lg bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700"
                    >
                      {t('Confirm')}
                    </button>
                    <button
                      onClick={() => setStatus(o, 'cancelled')}
                      className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                    >
                      {t('Reject')}
                    </button>
                  </>
                )}
                {NEXT_ACTIONS[o.status].map((next) => (
                  <button
                    key={next}
                    onClick={() => setStatus(o, next)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize ${
                      next === 'delivered'
                        ? 'bg-green-600 text-white'
                        : next === 'shipped'
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    {next}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
