'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError, revalidateStorefront } from '@/lib/api';
import { poishaToTakaInput, takaInputToPoisha } from '@/lib/format';

interface ShopSettings {
  id: string;
  name: { bn: string; en: string };
  slug: string;
  contactPhone: string;
  pickupPoint: string | null;
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
  pickupDiscountRules: string | null;
  answerStyle: string | null;
}

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-sm font-medium';

export default function SettingsPage() {
  const { t } = useT();
  const [shop, setShop] = useState<ShopSettings | null>(null);
  const [insideFee, setInsideFee] = useState('');
  const [outsideFee, setOutsideFee] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<ShopSettings>('/shops/me')
      .then((s) => {
        setShop(s);
        setInsideFee(poishaToTakaInput(s.courierFees.insideDhakaPoisha));
        setOutsideFee(poishaToTakaInput(s.courierFees.outsideDhakaPoisha));
      })
      .catch(() => setError(t('Could not load shop settings')));
  }, []);

  if (error && !shop) {
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  }
  if (!shop) {
    return <p className="py-12 text-center text-sm text-gray-500">Loading…</p>;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!shop) return;
    setError(null);
    setBusy(true);
    try {
      const updated = await api<ShopSettings>('/shops/me', {
        method: 'PATCH',
        body: {
          name: shop.name,
          contactPhone: shop.contactPhone,
          pickupPoint: shop.pickupPoint || undefined,
          courierFees: {
            insideDhakaPoisha: takaInputToPoisha(insideFee || '0'),
            outsideDhakaPoisha: takaInputToPoisha(outsideFee || '0'),
          },
          pickupDiscountRules: shop.pickupDiscountRules || undefined,
          answerStyle: shop.answerStyle || undefined,
        },
      });
      setShop(updated);
      await revalidateStorefront(updated.slug);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  const storefrontUrl = `${window.location.origin}/s/${shop.slug}`;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-2 text-2xl font-bold">{t('Shop settings')}</h1>
      <p className="mb-6 text-sm text-gray-600">
        Public storefront:{' '}
        <a href={storefrontUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">
          {storefrontUrl}
        </a>
      </p>

      <form onSubmit={save} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6">
        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>Shop name (Bengali)</span>
            <input
              required
              value={shop.name.bn}
              onChange={(e) => setShop({ ...shop, name: { ...shop.name, bn: e.target.value } })}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Shop name (English)</span>
            <input
              required
              value={shop.name.en}
              onChange={(e) => setShop({ ...shop, name: { ...shop.name, en: e.target.value } })}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Contact phone</span>
            <input
              required
              value={shop.contactPhone}
              onChange={(e) => setShop({ ...shop, contactPhone: e.target.value })}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Pickup point</span>
            <input
              value={shop.pickupPoint ?? ''}
              onChange={(e) => setShop({ ...shop, pickupPoint: e.target.value })}
              placeholder="e.g. GEC Circle, Chattogram"
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Courier fee — inside Dhaka (৳)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={insideFee}
              onChange={(e) => setInsideFee(e.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Courier fee — outside Dhaka (৳)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={outsideFee}
              onChange={(e) => setOutsideFee(e.target.value)}
              className={field}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>Pickup discount rules</span>
            <textarea
              rows={2}
              value={shop.pickupDiscountRules ?? ''}
              onChange={(e) => setShop({ ...shop, pickupDiscountRules: e.target.value })}
              placeholder="e.g. Pickup নিলে SSD-তে ৳100 ছাড়"
              className={field}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>Assistant tone rules</span>
            <textarea
              rows={3}
              value={shop.answerStyle ?? ''}
              onChange={(e) => setShop({ ...shop, answerStyle: e.target.value })}
              placeholder={'e.g. আমরা শব্দ ব্যবহার করবে না। উত্তরের শেষে "ধন্যবাদ" লিখবে। Emoji ব্যবহার করবে না।'}
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              Applied to every inbox assistant answer. Grounding rules (never
              invent prices) always win over style.
            </span>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Saving…') : t('Save settings')}
          </button>
          {saved && <span className="text-sm font-medium text-green-600">{t('Saved ✓')}</span>}
        </div>
      </form>
    </div>
  );
}
