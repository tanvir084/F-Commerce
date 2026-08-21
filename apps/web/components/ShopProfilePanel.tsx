'use client';

import { useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, revalidateStorefront } from '@/lib/api';
import type { ShopFeatures, TrustBadge, TrustBadgeIcon } from '@/lib/public-api';

/** Same set the storefront can render, in the order sellers usually want them. */
const ICONS: Array<{ key: TrustBadgeIcon; label: string }> = [
  { key: 'shield', label: 'Shield' },
  { key: 'truck', label: 'Delivery' },
  { key: 'qr', label: 'QR' },
  { key: 'gift', label: 'Gift' },
  { key: 'check', label: 'Check' },
];

const FEATURE_LABELS: Array<{
  key: keyof ShopFeatures;
  title: string;
  hint: string;
}> = [
  {
    key: 'warranty',
    title: 'Warranty',
    hint: 'Warranty fields on products and the warranty line buyers see. Turn off if you sell clothes, food or anything without a warranty.',
  },
  {
    key: 'condition',
    title: 'New / Pre-owned',
    hint: 'Condition badges and the condition filter. Turn off if everything you sell is new.',
  },
  {
    key: 'usedUnits',
    title: 'Per-unit verification (QR)',
    hint: 'Grading, serials and the QR verification page for individual second-hand units.',
  },
];

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

/**
 * What this shop actually deals in. Everything electronics-specific is a
 * switch here, so a clothing brand never sees warranty or QR anywhere.
 */
export function ShopProfilePanel({
  slug,
  initialFeatures,
  initialBadges,
}: {
  slug: string;
  initialFeatures: ShopFeatures;
  initialBadges: TrustBadge[];
}) {
  const { t } = useT();
  const [features, setFeatures] = useState<ShopFeatures>(initialFeatures);
  const [badges, setBadges] = useState<TrustBadge[]>(initialBadges);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setBadge(index: number, patch: Partial<TrustBadge>) {
    setBadges((list) => list.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  }

  async function save(reset = false) {
    setBusy(true);
    setError(null);
    try {
      await api('/shops/me', {
        method: 'PATCH',
        body: {
          features,
          // null hands the badges back to the defaults for these features.
          trustBadges: reset
            ? null
            : badges
                .map((b) => ({ icon: b.icon, text: b.text.trim() }))
                .filter((b) => b.text),
        },
      });
      await revalidateStorefront(slug);
      // The whole dashboard reads these switches, so reload rather than leave
      // half the pages showing fields the shop just turned off.
      window.location.reload();
    } catch {
      setError(t('Could not save'));
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="font-semibold">{t('What this shop sells')}</h2>
      <p className="mt-0.5 text-sm text-gray-500">
        {t('Turn off anything that does not apply to your products.')}
      </p>

      <div className="mt-4 flex flex-col gap-2.5">
        {FEATURE_LABELS.map(({ key, title, hint }) => (
          <label
            key={key}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 px-3.5 py-3 hover:bg-gray-50"
          >
            <input
              type="checkbox"
              checked={features[key]}
              onChange={(e) => setFeatures({ ...features, [key]: e.target.checked })}
              className="mt-0.5 h-4 w-4 flex-none accent-blue-600"
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium">{t(title)}</span>
              <span className="text-xs text-gray-500">{t(hint)}</span>
            </span>
          </label>
        ))}
      </div>

      <h3 className="mt-6 text-sm font-semibold">{t('Storefront badges')}</h3>
      <p className="mt-0.5 text-xs text-gray-500">
        {t('The chips under your shop name — write your own promise, up to 4.')}
      </p>

      <div className="mt-3 flex flex-col gap-2">
        {badges.map((badge, i) => (
          <div key={i} className="flex gap-2">
            <select
              value={badge.icon}
              onChange={(e) => setBadge(i, { icon: e.target.value as TrustBadgeIcon })}
              className={`${field} w-32 flex-none`}
            >
              {ICONS.map((icon) => (
                <option key={icon.key} value={icon.key}>
                  {icon.label}
                </option>
              ))}
            </select>
            <input
              value={badge.text}
              maxLength={40}
              onChange={(e) => setBadge(i, { text: e.target.value })}
              placeholder={t('e.g. 7 day exchange')}
              className={field}
            />
            <button
              type="button"
              onClick={() => setBadges(badges.filter((_, index) => index !== i))}
              className="rounded-md border border-gray-300 px-3 text-sm text-gray-600 hover:bg-gray-50"
            >
              ✕
            </button>
          </div>
        ))}
        {badges.length < 4 && (
          <button
            type="button"
            onClick={() => setBadges([...badges, { icon: 'check', text: '' }])}
            className="self-start text-sm font-medium text-blue-600 hover:underline"
          >
            + {t('Add badge')}
          </button>
        )}
      </div>

      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => save()}
          className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? t('Saving…') : t('Save')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => save(true)}
          className="text-sm font-medium text-gray-500 hover:underline disabled:opacity-50"
        >
          {t('Reset badges to defaults')}
        </button>
      </div>
    </section>
  );
}
