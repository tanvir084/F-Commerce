'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError, revalidateStorefront } from '@/lib/api';
import { poishaToTakaInput, takaInputToPoisha } from '@/lib/format';
import { ShopProfilePanel } from '@/components/ShopProfilePanel';
import { RtoShieldPanel, RtoShieldRule } from '@/components/RtoShieldPanel';
import { DEFAULT_HOURS, OpeningHoursPanel, ShopHours } from '@/components/OpeningHoursPanel';
import { ALL_FEATURES_ON, ShopFeatures, TrustBadge } from '@/lib/public-api';
import { useFeatures } from '@/lib/shop-features';

interface BlockedBuyer {
  id: string;
  phone: string;
  buyerName: string | null;
  reason: string | null;
  createdAt: string;
}

interface ShopSettings {
  id: string;
  name: { bn: string; en: string };
  slug: string;
  contactPhone: string;
  pickupPoint: string | null;
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
  pickupDiscountPoisha: number;
  pickupDiscountRules: string | null;
  answerStyle: string | null;
  warrantyExclusions: string[];
  advancePayment: { bkash: string; nagad: string; instructions: string } | null;
  facebookPixelId: string | null;
  steadfastConnected: boolean;
  pathaoConnected: boolean;
  features?: ShopFeatures;
  trustBadges?: TrustBadge[];
  whatsapp: string | null;
  messenger: string | null;
  rtoShield?: RtoShieldRule;
  hours?: ShopHours;
  crossCourierCheck?: boolean;
}

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-sm font-medium';

export default function SettingsPage() {
  const { t } = useT();
  const features = useFeatures();
  const [shop, setShop] = useState<ShopSettings | null>(null);
  const [insideFee, setInsideFee] = useState('');
  const [outsideFee, setOutsideFee] = useState('');
  const [exclusions, setExclusions] = useState('');
  const [pickupDiscount, setPickupDiscount] = useState('');
  const [advance, setAdvance] = useState({ bkash: '', nagad: '', instructions: '' });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sfKey, setSfKey] = useState('');
  const [sfSecret, setSfSecret] = useState('');
  const [sfStatus, setSfStatus] = useState<string | null>(null);
  const [sfBusy, setSfBusy] = useState(false);
  const [pt, setPt] = useState({ clientId: '', clientSecret: '', username: '', password: '', storeId: '' });
  const [ptStatus, setPtStatus] = useState<string | null>(null);
  const [ptBusy, setPtBusy] = useState(false);
  const [blocked, setBlocked] = useState<BlockedBuyer[]>([]);
  const [blockPhone, setBlockPhone] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [blockError, setBlockError] = useState<string | null>(null);

  useEffect(() => {
    api<BlockedBuyer[]>('/blocklist')
      .then(setBlocked)
      .catch(() => setBlocked([]));
  }, []);

  useEffect(() => {
    api<ShopSettings>('/shops/me')
      .then((s) => {
        setShop(s);
        setInsideFee(poishaToTakaInput(s.courierFees.insideDhakaPoisha));
        setOutsideFee(poishaToTakaInput(s.courierFees.outsideDhakaPoisha));
        setExclusions((s.warrantyExclusions ?? []).join('\n'));
        setPickupDiscount(poishaToTakaInput(s.pickupDiscountPoisha ?? 0));
        if (s.advancePayment) setAdvance(s.advancePayment);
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
          whatsapp: shop.whatsapp?.trim() || '',
          messenger: shop.messenger?.trim() || '',
          pickupDiscountPoisha: takaInputToPoisha(pickupDiscount || '0'),
          pickupDiscountRules: shop.pickupDiscountRules || undefined,
          answerStyle: shop.answerStyle || undefined,
          warrantyExclusions: exclusions
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 10),
          facebookPixelId: shop.facebookPixelId?.trim() || '',
          // Both numbers blank turns the advance-payment block off entirely.
          advancePayment:
            advance.bkash.trim() || advance.nagad.trim()
              ? {
                  bkash: advance.bkash.trim(),
                  nagad: advance.nagad.trim(),
                  instructions: advance.instructions.trim(),
                }
              : null,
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

  async function saveSteadfast() {
    if (!shop) return;
    setSfStatus(null);
    setSfBusy(true);
    try {
      const updated = await api<ShopSettings>('/shops/me', {
        method: 'PATCH',
        body: { steadfast: { apiKey: sfKey.trim(), secretKey: sfSecret.trim() } },
      });
      setShop(updated);
      setSfKey('');
      setSfSecret('');
      setSfStatus(t('Keys saved ✓ — now test the connection'));
    } catch (err) {
      setSfStatus(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setSfBusy(false);
    }
  }

  async function testSteadfast() {
    setSfStatus(null);
    setSfBusy(true);
    try {
      await api('/shops/me/courier-test', { method: 'POST', body: { provider: 'steadfast' } });
      setSfStatus(t('Connection OK ✓'));
    } catch (err) {
      setSfStatus(err instanceof ApiError ? t(err.message) : t('Connection failed'));
    } finally {
      setSfBusy(false);
    }
  }

  const ptComplete =
    pt.clientId.trim() && pt.clientSecret.trim() && pt.username.trim() &&
    pt.password.trim() && parseInt(pt.storeId, 10) > 0;

  async function savePathao() {
    if (!shop) return;
    setPtStatus(null);
    setPtBusy(true);
    try {
      const updated = await api<ShopSettings>('/shops/me', {
        method: 'PATCH',
        body: {
          pathao: {
            clientId: pt.clientId.trim(),
            clientSecret: pt.clientSecret.trim(),
            username: pt.username.trim(),
            password: pt.password,
            storeId: parseInt(pt.storeId, 10),
          },
        },
      });
      setShop(updated);
      setPt({ clientId: '', clientSecret: '', username: '', password: '', storeId: '' });
      setPtStatus(t('Keys saved ✓ — now test the connection'));
    } catch (err) {
      setPtStatus(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setPtBusy(false);
    }
  }

  async function addBlock() {
    setBlockError(null);
    try {
      await api('/blocklist', {
        method: 'POST',
        body: { phone: blockPhone.trim(), reason: blockReason.trim() || undefined },
      });
      setBlockPhone('');
      setBlockReason('');
      setBlocked(await api<BlockedBuyer[]>('/blocklist'));
    } catch (err) {
      setBlockError(
        err instanceof ApiError ? t(err.message) : t('Could not update the blocklist'),
      );
    }
  }

  async function removeBlock(id: string) {
    setBlockError(null);
    try {
      await api(`/blocklist/${id}`, { method: 'DELETE' });
      setBlocked((rows) => rows.filter((r) => r.id !== id));
    } catch (err) {
      setBlockError(
        err instanceof ApiError ? t(err.message) : t('Could not update the blocklist'),
      );
    }
  }

  async function testPathao() {
    setPtStatus(null);
    setPtBusy(true);
    try {
      await api('/shops/me/courier-test', { method: 'POST', body: { provider: 'pathao' } });
      setPtStatus(t('Connection OK ✓'));
    } catch (err) {
      setPtStatus(err instanceof ApiError ? t(err.message) : t('Connection failed'));
    } finally {
      setPtBusy(false);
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
            <span className={label}>{t('Shop name (Bengali)')}</span>
            <input
              required
              value={shop.name.bn}
              onChange={(e) => setShop({ ...shop, name: { ...shop.name, bn: e.target.value } })}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>{t('Shop name (English)')}</span>
            <input
              required
              value={shop.name.en}
              onChange={(e) => setShop({ ...shop, name: { ...shop.name, en: e.target.value } })}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>{t('Contact phone')}</span>
            <input
              required
              value={shop.contactPhone}
              onChange={(e) => setShop({ ...shop, contactPhone: e.target.value })}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>{t('Pickup point')}</span>
            <input
              value={shop.pickupPoint ?? ''}
              onChange={(e) => setShop({ ...shop, pickupPoint: e.target.value })}
              placeholder="e.g. GEC Circle, Chattogram"
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>{t('Courier fee — inside Dhaka (৳)')}</span>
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
            <span className={label}>{t('Courier fee — outside Dhaka (৳)')}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={outsideFee}
              onChange={(e) => setOutsideFee(e.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>{t('WhatsApp number')}</span>
            <input
              value={shop.whatsapp ?? ''}
              onChange={(e) => setShop({ ...shop, whatsapp: e.target.value })}
              placeholder="01XXXXXXXXX"
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              {t('Adds a chat button to your storefront and lets you send order summaries in one tap. Leave empty to hide it.')}
            </span>
          </label>
          <label className="block">
            <span className={label}>{t('Messenger page')}</span>
            <input
              value={shop.messenger ?? ''}
              onChange={(e) => setShop({ ...shop, messenger: e.target.value })}
              placeholder={t('page username, or the full link')}
              className={field}
            />
          </label>

          <label className="block">
            <span className={label}>{t('Pickup discount (৳)')}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={pickupDiscount}
              onChange={(e) => setPickupDiscount(e.target.value)}
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              {t('Taken off any order the buyer collects instead of couriers. A product can set its own amount.')}
            </span>
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>{t('Pickup discount rules')}</span>
            <textarea
              rows={2}
              value={shop.pickupDiscountRules ?? ''}
              onChange={(e) => setShop({ ...shop, pickupDiscountRules: e.target.value })}
              placeholder="e.g. Pickup নিলে SSD-তে ৳100 ছাড়"
              className={field}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>{t('Assistant tone rules')}</span>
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
          <label className="block sm:col-span-2">
            <span className={label}>{t('Facebook Pixel ID')}</span>
            <input
              value={shop.facebookPixelId ?? ''}
              onChange={(e) => setShop({ ...shop, facebookPixelId: e.target.value })}
              placeholder="e.g. 1234567890123456"
              inputMode="numeric"
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              {t('From Facebook Events Manager. Leave empty and no tracking script loads at all.')}
            </span>
          </label>

          <label className="block sm:col-span-2">
            <span className={label}>{t('Facebook Pixel ID')}</span>
            <input
              value={shop.facebookPixelId ?? ''}
              onChange={(e) =>
                setShop({ ...shop, facebookPixelId: e.target.value.replace(/\D/g, '') })
              }
              placeholder={t('digits only — leave empty to turn it off')}
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              {t('Tracks storefront visits and orders for your Facebook ads. Nothing loads for buyers if this is empty.')}
            </span>
          </label>

          <label className="block">
            <span className={label}>{t('bKash number')}</span>
            <input
              value={advance.bkash}
              onChange={(e) => setAdvance({ ...advance, bkash: e.target.value })}
              placeholder="01XXXXXXXXX"
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>{t('Nagad number')}</span>
            <input
              value={advance.nagad}
              onChange={(e) => setAdvance({ ...advance, nagad: e.target.value })}
              placeholder="01XXXXXXXXX"
              className={field}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>{t('Payment instructions')}</span>
            <input
              value={advance.instructions}
              onChange={(e) => setAdvance({ ...advance, instructions: e.target.value })}
              placeholder={t('e.g. Send Money করে trxID আমাদের inbox করুন')}
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              {t('Shown on the order confirmation so a buyer can pay an advance. Leave both empty to turn it off.')}
            </span>
          </label>

          {features.warranty && (
            <label className="block sm:col-span-2">
              <span className={label}>{t('Warranty void conditions')}</span>
              <textarea
                rows={4}
                value={exclusions}
                onChange={(e) => setExclusions(e.target.value)}
                className={field}
              />
              <span className="mt-1 block text-xs text-gray-500">
                {t('One rule per line — shown on every QR verification page. Clear all lines to hide the block.')}
              </span>
            </label>
          )}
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

      <RtoShieldPanel
        initial={
          shop.rtoShield ?? {
            enabled: false,
            applyTo: 'high',
            requireOtp: true,
            advancePoisha: 0,
          }
        }
        hasAdvanceNumbers={!!(shop.advancePayment?.bkash || shop.advancePayment?.nagad)}
        crossCourierCheck={shop.crossCourierCheck ?? false}
      />

      <OpeningHoursPanel slug={shop.slug} initial={shop.hours ?? DEFAULT_HOURS} />

      <ShopProfilePanel
        slug={shop.slug}
        initialFeatures={shop.features ?? ALL_FEATURES_ON}
        initialBadges={shop.trustBadges ?? []}
      />

      {/* Courier (Steadfast) */}
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
        <div className="mb-1 flex items-center gap-2">
          <h2 className="font-semibold">Courier — Steadfast</h2>
          {shop.steadfastConnected ? (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
              {t('Connected')}
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">
              {t('Not connected')}
            </span>
          )}
        </div>
        <p className="mb-4 text-sm text-gray-500">
          {t('Get your API keys from the Steadfast merchant portal (Settings → API), then book parcels straight from the Orders page.')}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>API Key</span>
            <input
              value={sfKey}
              onChange={(e) => setSfKey(e.target.value)}
              placeholder={shop.steadfastConnected ? '••••••••  (saved)' : ''}
              className={field}
            />
          </label>
          <label className="block">
            <span className={label}>Secret Key</span>
            <input
              value={sfSecret}
              onChange={(e) => setSfSecret(e.target.value)}
              type="password"
              placeholder={shop.steadfastConnected ? '••••••••  (saved)' : ''}
              className={field}
            />
          </label>
        </div>
        {sfStatus && <p className="mt-3 text-sm font-medium text-slate-700">{sfStatus}</p>}
        <div className="mt-4 flex gap-2">
          <button
            onClick={saveSteadfast}
            disabled={sfBusy || !sfKey.trim() || !sfSecret.trim()}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {t('Save keys')}
          </button>
          <button
            onClick={testSteadfast}
            disabled={sfBusy || !shop.steadfastConnected}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {t('Test connection')}
          </button>
        </div>
      </section>

      {/* Courier (Pathao) */}
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
        <div className="mb-1 flex items-center gap-2">
          <h2 className="font-semibold">Courier — Pathao</h2>
          {shop.pathaoConnected ? (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
              {t('Connected')}
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">
              {t('Not connected')}
            </span>
          )}
        </div>
        <p className="mb-4 text-sm text-gray-500">
          {t('Get API credentials from merchant.pathao.com → Developer API. Booking asks for the recipient city & zone.')}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>Client ID</span>
            <input value={pt.clientId} onChange={(e) => setPt((v) => ({ ...v, clientId: e.target.value }))} placeholder={shop.pathaoConnected ? '••••••••  (saved)' : ''} className={field} />
          </label>
          <label className="block">
            <span className={label}>Client Secret</span>
            <input value={pt.clientSecret} onChange={(e) => setPt((v) => ({ ...v, clientSecret: e.target.value }))} type="password" placeholder={shop.pathaoConnected ? '••••••••  (saved)' : ''} className={field} />
          </label>
          <label className="block">
            <span className={label}>{t('Merchant email (username)')}</span>
            <input value={pt.username} onChange={(e) => setPt((v) => ({ ...v, username: e.target.value }))} className={field} />
          </label>
          <label className="block">
            <span className={label}>{t('Merchant password')}</span>
            <input value={pt.password} onChange={(e) => setPt((v) => ({ ...v, password: e.target.value }))} type="password" className={field} />
          </label>
          <label className="block">
            <span className={label}>Store ID</span>
            <input value={pt.storeId} onChange={(e) => setPt((v) => ({ ...v, storeId: e.target.value }))} type="number" min="1" className={field} />
          </label>
        </div>
        {ptStatus && <p className="mt-3 text-sm font-medium text-slate-700">{ptStatus}</p>}
        <div className="mt-4 flex gap-2">
          <button
            onClick={savePathao}
            disabled={ptBusy || !ptComplete}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {t('Save keys')}
          </button>
          <button
            onClick={testPathao}
            disabled={ptBusy || !shop.pathaoConnected}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {t('Test connection')}
          </button>
        </div>
      </section>

      {/* Blocked buyers */}
      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="font-semibold">{t('Blocked buyers')}</h2>
        <p className="mb-4 text-sm text-gray-500">
          {t(
            'Blocked buyers cannot place new orders from your storefront. Their old orders stay untouched.',
          )}
        </p>

        {blockError && (
          <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {blockError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <input
            value={blockPhone}
            onChange={(e) => setBlockPhone(e.target.value)}
            placeholder="01XXXXXXXXX"
            className={`${field} w-44`}
          />
          <input
            value={blockReason}
            onChange={(e) => setBlockReason(e.target.value)}
            placeholder={t('Reason (optional)')}
            className={`${field} w-64`}
          />
          <button
            onClick={addBlock}
            disabled={!blockPhone.trim()}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {t('Block')}
          </button>
        </div>

        {blocked.length === 0 ? (
          <p className="mt-4 text-sm text-gray-400">{t('No blocked buyers')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-gray-100">
            {blocked.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="font-mono font-semibold">{b.phone}</span>
                {b.buyerName && <span className="text-gray-600">{b.buyerName}</span>}
                {b.reason && <span className="text-gray-400">· {b.reason}</span>}
                <button
                  onClick={() => removeBlock(b.id)}
                  className="ml-auto font-medium text-blue-600 hover:underline"
                >
                  {t('Unblock')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
