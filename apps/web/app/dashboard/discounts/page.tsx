'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError, revalidateStorefront } from '@/lib/api';
import { formatTaka, poishaToTakaInput, takaInputToPoisha } from '@/lib/format';
import type { Product } from '@/lib/types';

interface Campaign {
  id: string;
  name: string;
  type: 'percent' | 'flat';
  value: number;
  categories: string[];
  productIds: string[];
  startsAt: string;
  endsAt: string;
  active: boolean;
  bannerText: string | null;
  running: boolean;
}

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-xs font-medium text-slate-600';

const emptyForm = {
  name: '',
  type: 'percent' as 'percent' | 'flat',
  value: '10',
  categories: [] as string[],
  productIds: [] as string[],
  startsAt: new Date().toISOString().slice(0, 10),
  endsAt: '',
  active: true,
  bannerText: '',
};

export default function DiscountsPage() {
  const { t } = useT();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'scheduled' | 'off'>('all');
  const [slug, setSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setCampaigns(await api<Campaign[]>('/discounts'));
    } catch {
      setError(t('Could not load campaigns'));
    }
  }, []);

  useEffect(() => {
    refresh();
    api<Product[]>('/products').then(setProducts).catch(() => {});
    api<{ slug: string }>('/shops/me').then((s) => setSlug(s.slug)).catch(() => {});
  }, [refresh]);

  const categories = [...new Set(products.map((p) => p.category))];

  function startEdit(c: Campaign) {
    setEditingId(c.id);
    setShowForm(true);
    setForm({
      name: c.name,
      type: c.type,
      value: c.type === 'flat' ? poishaToTakaInput(c.value) : String(c.value),
      categories: c.categories,
      productIds: c.productIds,
      startsAt: c.startsAt.slice(0, 10),
      endsAt: c.endsAt.slice(0, 10),
      active: c.active,
      bannerText: c.bannerText ?? '',
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const body = {
      name: form.name.trim(),
      type: form.type,
      value:
        form.type === 'flat'
          ? takaInputToPoisha(form.value || '0')
          : parseInt(form.value, 10),
      categories: form.categories,
      productIds: form.productIds,
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      active: form.active,
      bannerText: form.bannerText.trim() || undefined,
    };
    try {
      if (editingId) {
        await api(`/discounts/${editingId}`, { method: 'PATCH', body });
      } else {
        await api('/discounts', { method: 'POST', body });
      }
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      if (slug) revalidateStorefront(slug);
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save the campaign'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: Campaign) {
    if (!confirm(`Delete campaign "${c.name}"?`)) return;
    await api(`/discounts/${c.id}`, { method: 'DELETE' });
    if (slug) revalidateStorefront(slug);
    refresh();
  }

  function toggleScope(kind: 'categories' | 'productIds', id: string) {
    setForm((f) => ({
      ...f,
      [kind]: f[kind].includes(id)
        ? f[kind].filter((x) => x !== id)
        : [...f[kind], id],
    }));
  }

  const shownCampaigns = campaigns.filter((c) => {
    switch (statusFilter) {
      case 'running':
        return c.running;
      case 'scheduled':
        return c.active && !c.running;
      case 'off':
        return !c.active;
      default:
        return true;
    }
  });

  /** Client-side preview of affected products with sale prices. */
  const preview = products
    .map((p) => {
      const inScope =
        (form.categories.length === 0 && form.productIds.length === 0) ||
        form.categories.includes(p.category) ||
        form.productIds.includes(p.id);
      if (!inScope) return null;
      const value =
        form.type === 'flat'
          ? takaInputToPoisha(form.value || '0')
          : parseInt(form.value || '0', 10);
      const sale =
        form.type === 'percent'
          ? Math.round((p.pricePoisha * (100 - value)) / 100)
          : Math.max(0, p.pricePoisha - value);
      if (!Number.isFinite(sale) || sale >= p.pricePoisha) return null;
      return { id: p.id, name: p.name, before: p.pricePoisha, after: sale };
    })
    .filter(Boolean) as Array<{ id: string; name: string; before: number; after: number }>;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="font-grotesk text-2xl font-bold">{t('Discounts')}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Campaign বানান — storefront, assistant ও generated post সবখানে ছাড়ের দাম দেখাবে
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setEditingId(null);
            setForm(emptyForm);
          }}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-700"
        >
          {showForm ? t('Close') : t('+ New campaign')}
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className={label}>{t('Campaign name')}</span>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. অগাস্ট SSD অফার"
                className={field}
              />
            </label>

            <div>
              <span className={label}>{t('Discount type')}</span>
              <div className="flex overflow-hidden rounded-lg border border-slate-200 text-sm font-semibold">
                {(['percent', 'flat'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, type: t }))}
                    className={`flex-1 py-2 ${
                      form.type === t ? 'bg-blue-600 text-white' : 'bg-white text-slate-500'
                    }`}
                  >
                    {t === 'percent' ? '% ছাড়' : '৳ ছাড়'}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className={label}>{form.type === 'percent' ? 'Percent (1–90)' : 'Amount (৳)'}</span>
              <input
                required
                type="number"
                min="1"
                max={form.type === 'percent' ? 90 : undefined}
                step={form.type === 'percent' ? 1 : 0.01}
                value={form.value}
                onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                className={field}
              />
            </label>

            <label className="block">
              <span className={label}>শুরু</span>
              <input
                required
                type="date"
                value={form.startsAt}
                onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
                className={field}
              />
            </label>
            <label className="block">
              <span className={label}>শেষ</span>
              <input
                required
                type="date"
                value={form.endsAt}
                onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
                className={field}
              />
            </label>

            <label className="block sm:col-span-2">
              <span className={label}>{t('Storefront banner (optional)')}</span>
              <input
                value={form.bannerText}
                onChange={(e) => setForm((f) => ({ ...f, bannerText: e.target.value }))}
                placeholder="e.g. SSD-তে ১০% ছাড় — ৩১ আগস্ট পর্যন্ত"
                className={field}
              />
            </label>
          </div>

          <div>
            <span className={label}>Applies to — খালি রাখলে সব product</span>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleScope('categories', c)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    form.categories.includes(c)
                      ? 'border border-blue-200 bg-blue-50 text-blue-700'
                      : 'border border-slate-200 text-slate-500'
                  }`}
                >
                  {form.categories.includes(c) ? '✓ ' : ''}
                  {c}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {products.slice(0, 20).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleScope('productIds', p.id)}
                  className={`rounded-full px-3 py-1.5 text-xs ${
                    form.productIds.includes(p.id)
                      ? 'border border-blue-200 bg-blue-50 font-semibold text-blue-700'
                      : 'border border-slate-200 text-slate-500'
                  }`}
                >
                  {form.productIds.includes(p.id) ? '✓ ' : ''}
                  {p.name.length > 28 ? `${p.name.slice(0, 28)}…` : p.name}
                </button>
              ))}
            </div>
          </div>

          {preview.length > 0 && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <p className="font-grotesk mb-2 text-[11px] uppercase tracking-[0.12em] text-slate-400">
                Discounted prices — preview ({preview.length})
              </p>
              <div className="flex flex-col gap-1.5 text-[13px]">
                {preview.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>{p.name}</span>
                    <span>
                      <span className="mr-2 text-slate-400 line-through">{formatTaka(p.before)}</span>
                      <strong className="font-baloo font-bold text-red-700">{formatTaka(p.after)}</strong>
                    </span>
                  </div>
                ))}
                {preview.length > 5 && (
                  <span className="text-xs text-slate-400">+{preview.length - 5} more…</span>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center gap-4">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? t('Saving…') : editingId ? t('Update campaign') : t('Create campaign')}
            </button>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
              />
              {t('Active')}
            </label>
          </div>
        </form>
      )}

      <div className="mb-3 flex gap-1.5">
        {([
          ['all', t('All')],
          ['running', t('Running')],
          ['scheduled', t('Scheduled')],
          ['off', t('Off')],
        ] as const).map(([key, lbl]) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              statusFilter === key ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-500'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        {shownCampaigns.length === 0 && !showForm && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            কোনো campaign নেই — “New campaign” দিয়ে প্রথম offer বানান।
          </div>
        )}
        {shownCampaigns.map((c) => (
          <div
            key={c.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-semibold">
                {c.name}
                {c.running ? (
                  <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                    Running
                  </span>
                ) : c.active ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                    Scheduled/ended
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-400">
                    Off
                  </span>
                )}
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {c.type === 'percent' ? `${c.value}% off` : `${formatTaka(c.value)} off`} ·{' '}
                {c.categories.length || c.productIds.length
                  ? [...c.categories, ...(c.productIds.length ? [`${c.productIds.length} product`] : [])].join(', ')
                  : 'সব product'}{' '}
                · {c.startsAt.slice(0, 10)} → {c.endsAt.slice(0, 10)}
              </p>
            </div>
            <div className="flex flex-none gap-3 text-sm font-medium">
              <button onClick={() => startEdit(c)} className="text-blue-600 hover:underline">
                {t('Edit')}
              </button>
              <button onClick={() => remove(c)} className="text-red-600 hover:underline">
                {t('Delete')}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
