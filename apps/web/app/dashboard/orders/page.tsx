'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { useShopEvents } from '@/lib/use-shop-events';
import { useConfirm } from '@/components/ConfirmDialog';
import { api, ApiError } from '@/lib/api';
import { copyText, formatDate, formatTaka, takaInputToPoisha, toInt } from '@/lib/format';
import {
  AlertIcon,
  CameraIcon,
  CheckIcon,
  ExternalLinkIcon,
  GlobeIcon,
  MapPinIcon,
  PenIcon,
  ShieldIcon,
  TruckIcon,
  XIcon,
} from '@/components/icons';
import type { Product } from '@/lib/types';
import { BD_DIVISIONS } from '@/lib/bd-geo';
import { orderSummary, whatsappLink, whatsappNumber } from '@/lib/chat-links';

type OrderStatus = 'requested' | 'pending' | 'shipped' | 'delivered' | 'returned' | 'cancelled';
type OrderSource = 'dashboard' | 'storefront';

interface Order {
  id: string;
  buyerName: string;
  buyerPhone: string;
  address: string | null;
  district: string | null;
  thana: string | null;
  channel: 'courier' | 'pickup';
  /** Carrier for this parcel — API booking or the seller's own hand-over. */
  courier: string | null;
  items: Array<{
    productId: string;
    name: string;
    /** '' for a product without variants. */
    variantLabel: string;
    /** Sold while out of stock — cannot ship until the goods arrive. */
    preOrder?: boolean;
    preOrderExpectedAt?: string | null;
    unitPricePoisha: number;
    qty: number;
  }>;
  subtotalPoisha: number;
  courierPoisha: number;
  advancePoisha: number;
  codDuePoisha: number;
  status: OrderStatus;
  source: OrderSource;
  /** RTO shield outcome; null = the rule did not apply to this buyer. */
  verification: {
    risk: 'new' | 'good' | 'watch' | 'high';
    reasons: string[];
    otpRequired: boolean;
    otpVerifiedAt: string | null;
    advanceRequiredPoisha: number;
    advanceClaim: {
      method: string;
      trxId: string;
      claimedAt: string;
      verifiedAt: string | null;
      duplicate: boolean;
    } | null;
    verified: boolean;
  } | null;
  note: string | null;
  trackingNote: string | null;
  courierBooking: {
    provider: string;
    consignmentId: string;
    trackingCode: string;
    trackingUrl: string;
    bookedAt: string;
  } | null;
  createdAt: string;
  hasPreOrder?: boolean;
  trackToken: string | null;
  /** Same transaction id claimed on another order. */
  duplicateAdvance?: boolean;
  /** When the sale happened — a backdated manual order differs from createdAt. */
  placedAt: string;
  fraud: {
    priorOrders: number;
    delivered: number;
    returned: number;
    cancelled: number;
    risk: 'new' | 'good' | 'watch' | 'high';
  };
  blocked: boolean;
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

function RiskBadge({ fraud, t }: { fraud: Order['fraud']; t: (s: string) => string }) {
  if (!fraud) return null;
  const bad = fraud.returned + fraud.cancelled;
  switch (fraud.risk) {
    case 'new':
      return (
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
          {t('New customer')}
        </span>
      );
    case 'good':
      return (
        <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-700">
          <CheckIcon size={11} strokeWidth={3} className="inline" /> {fraud.delivered}{' '}
          {t('delivered before')}
        </span>
      );
    case 'watch':
      return (
        <span
          className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
          title={`${fraud.priorOrders} orders · ${fraud.delivered} delivered · ${fraud.returned} returned · ${fraud.cancelled} cancelled`}
        >
          <AlertIcon size={11} strokeWidth={2.5} className="inline" /> {bad}{' '}
          {t('returned/cancelled')}
        </span>
      );
    case 'high':
      return (
        <span
          className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700"
          title={`${fraud.priorOrders} orders · ${fraud.delivered} delivered · ${fraud.returned} returned · ${fraud.cancelled} cancelled`}
        >
          <AlertIcon size={11} strokeWidth={2.5} className="inline" /> {t('High risk')} · {bad}{' '}
          {t('returned/cancelled')}
        </span>
      );
  }
}

/** Today as yyyy-mm-dd in the seller's own timezone, for the date input. */
function today(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** When the sale happened; older orders only carry the row timestamp. */
function saleTime(order: Order): number {
  return new Date(order.placedAt ?? order.createdAt).getTime();
}

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-xs font-medium text-slate-600';

interface FormLine {
  productId: string;
  /** '' when the picked product has no variants. */
  variantId: string;
  qty: string;
}

export default function OrdersPage() {
  const { t } = useT();
  const { confirm, dialog } = useConfirm();
  // null = still loading; [] = genuinely empty. Without the distinction the
  // page tells a busy seller they have no orders on every refresh.
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [filter, setFilter] = useState<'' | OrderStatus>('');
  const [sourceFilter, setSourceFilter] = useState<'' | OrderSource>('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'cod-desc'>('newest');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [courierName, setCourierName] = useState('');
  const [channel, setChannel] = useState<'courier' | 'pickup'>('courier');
  const [lines, setLines] = useState<FormLine[]>([{ productId: '', variantId: '', qty: '1' }]);
  const [courierTk, setCourierTk] = useState('');
  const [advanceTk, setAdvanceTk] = useState('');
  // Sale date + seller note: a Facebook order is often entered the next day.
  const [placedAt, setPlacedAt] = useState(today());
  const [note, setNote] = useState('');
  const [showShot, setShowShot] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [couriers, setCouriers] = useState({ steadfast: false, pathao: false });
  const [shopPickupDiscount, setShopPickupDiscount] = useState(0);
  const [shopName, setShopName] = useState('');
  const [pathaoFor, setPathaoFor] = useState<Order | null>(null);
  const [cities, setCities] = useState<Array<{ id: number; name: string }>>([]);
  const [zones, setZones] = useState<Array<{ id: number; name: string }>>([]);
  const [cityId, setCityId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [booking, setBooking] = useState(false);

  const refresh = useCallback(
    async (status: '' | OrderStatus, source: '' | OrderSource) => {
      const query = new URLSearchParams();
      if (status) query.set('status', status);
      if (source) query.set('source', source);
      const qs = query.toString();
      try {
        setOrders(await api<Order[]>(`/orders${qs ? `?${qs}` : ''}`));
      } catch {
        setError(t('Could not load orders'));
      }
    },
    [],
  );

  // A buyer's order appears while the seller is looking at the page.
  useShopEvents((type) => {
    if (type.startsWith('order')) refresh(filter, sourceFilter);
  });

  useEffect(() => {
    refresh(filter, sourceFilter);
    api<Product[]>('/products')
      .then(setProducts)
      .catch(() => setError(t('Could not load products — is the API running?')));
    api<{
      steadfastConnected: boolean;
      pathaoConnected: boolean;
      pickupDiscountPoisha?: number;
      name?: { bn: string; en: string };
    }>('/shops/me')
      .then((s) => {
        setCouriers({ steadfast: s.steadfastConnected, pathao: s.pathaoConnected });
        setShopPickupDiscount(s.pickupDiscountPoisha ?? 0);
        setShopName(s.name?.bn ?? '');
      })
      .catch(() => {});
  }, [filter, sourceFilter, refresh]);

  const shownOrders = (orders ?? [])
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
          return saleTime(a) - saleTime(b);
        case 'cod-desc':
          return b.codDuePoisha - a.codDuePoisha;
        default:
          return saleTime(b) - saleTime(a);
      }
    });

  /** What one unit of this line costs — the variant's price when chosen. */
  const linePrice = (line: FormLine): number => {
    const p = products.find((x) => x.id === line.productId);
    if (!p) return 0;
    const v = p.variants?.find((x) => x.id === line.variantId);
    return v?.pricePoisha ?? p.pricePoisha;
  };
  const grossSubtotal = lines.reduce(
    (sum, line) => sum + linePrice(line) * toInt(line.qty, 0),
    0,
  );
  // Mirrors the server: a pickup order gets the product's own discount, or
  // the shop-wide one when the product doesn't set its own.
  const pickupOff =
    channel !== 'pickup'
      ? 0
      : lines.reduce((sum, line) => {
          const p = products.find((x) => x.id === line.productId);
          if (!p) return sum;
          const per = p.pickupDiscountPoisha ?? shopPickupDiscount;
          return sum + per * toInt(line.qty, 0);
        }, 0);
  const subtotal = Math.max(0, grossSubtotal - pickupOff);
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
          district: channel === 'courier' && district ? district : undefined,
          thana: channel === 'courier' && thana.trim() ? thana.trim() : undefined,
          courier: channel === 'courier' && courierName.trim() ? courierName.trim() : undefined,
          channel,
          items: lines
            .filter((l) => l.productId)
            .map((l) => ({
              productId: l.productId,
              ...(l.variantId ? { variantId: l.variantId } : {}),
              qty: toInt(l.qty, 1) || 1,
            })),
          courierPoisha: takaInputToPoisha(courierTk || '0'),
          advancePoisha: takaInputToPoisha(advanceTk || '0'),
          // Only sent when actually backdating. Today's date must NOT be sent
          // as local noon — before noon that is "the future" to the server.
          // Local noon on a past day keeps the sale on that day in every TZ.
          placedAt:
            placedAt === today()
              ? undefined
              : new Date(`${placedAt}T12:00:00`).toISOString(),
          note: note.trim() || undefined,
        },
      });
      setBuyerName('');
      setBuyerPhone('');
      setAddress('');
      setDistrict('');
      setThana('');
      setCourierName('');
      setLines([{ productId: '', variantId: '', qty: '1' }]);
      setCourierTk('');
      setAdvanceTk('');
      setPlacedAt(today());
      setNote('');
      setShowForm(false);
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not create the order'));
    } finally {
      setBusy(false);
    }
  }

  async function parseScreenshot(file: File) {
    setError(null);
    setParsing(true);
    setUnmatched([]);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const draft = await api<{
        buyerName: string | null;
        buyerPhone: string | null;
        phoneValid: boolean;
        address: string | null;
        channel: 'courier' | 'pickup' | null;
        items: Array<{ name: string; qty: number; productId: string | null }>;
      }>('/orders/parse-screenshot', { method: 'POST', formData });

      // Prefill the order form with everything the model could read.
      setBuyerName(draft.buyerName ?? '');
      setBuyerPhone(draft.buyerPhone ?? '');
      setAddress(draft.address ?? '');
      if (draft.channel) setChannel(draft.channel);
      const matched = draft.items.filter((i) => i.productId);
      setLines(
        matched.length > 0
          ? matched.map((i) => ({ productId: i.productId!, variantId: '', qty: String(i.qty) }))
          : [{ productId: '', variantId: '', qty: '1' }],
      );
      setUnmatched(draft.items.filter((i) => !i.productId).map((i) => i.name));
      setShowShot(false);
      setShowForm(true);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not read the screenshot'));
    } finally {
      setParsing(false);
    }
  }

  async function toggleBlock(order: Order) {
    setError(null);
    try {
      if (order.blocked) {
        const list = await api<Array<{ id: string; phone: string }>>('/blocklist');
        // The API stores normalized numbers; compare on digits only so an
        // unblock never silently no-ops.
        const digits = (v: string) => v.replace(/\D/g, '');
        const row = list.find((b) => digits(b.phone) === digits(order.buyerPhone));
        if (row) {
          await api(`/blocklist/${row.id}`, { method: 'DELETE' });
        } else {
          setError(t('Could not update the blocklist'));
          return;
        }
      } else {
        const ok = await confirm(
          `${order.buyerPhone} — ${t('Block this buyer from placing new online orders?')}`,
          { danger: true },
        );
        if (!ok) return;
        await api('/blocklist', {
          method: 'POST',
          body: { phone: order.buyerPhone, buyerName: order.buyerName },
        });
      }
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not update the blocklist'));
    }
  }

  async function bookCourier(order: Order) {
    if (!(await confirm(t('Book this parcel with Steadfast?')))) return;
    setError(null);
    try {
      await api(`/orders/${order.id}/book-courier`, {
        method: 'POST',
        body: { provider: 'steadfast' },
      });
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Courier booking failed'));
    }
  }

  /** Pathao's city list uses the district names; pick the matching one automatically. */
  function cityMatching(list: Array<{ id: number; name: string }>, district: string | null) {
    if (!district) return null;
    const want = district.toLowerCase();
    return list.find((c) => c.name.toLowerCase() === want) ?? null;
  }

  function openPathao(order: Order) {
    setPathaoFor(order);
    setCityId('');
    setZoneId('');
    setZones([]);
    setError(null);
    if (cities.length === 0) {
      api<Array<{ id: number; name: string }>>('/shops/me/pathao/cities')
        .then((list) => {
          setCities(list);
          const match = cityMatching(list, order.district);
          if (match) pickCity(String(match.id));
        })
        .catch((err) =>
          setError(err instanceof ApiError ? t(err.message) : t('Courier booking failed')),
        );
    } else {
      const match = cityMatching(cities, order.district);
      if (match) pickCity(String(match.id));
    }
  }

  function pickCity(id: string) {
    setCityId(id);
    setZoneId('');
    setZones([]);
    if (id) {
      api<Array<{ id: number; name: string }>>(`/shops/me/pathao/cities/${id}/zones`)
        .then(setZones)
        .catch((err) =>
          setError(err instanceof ApiError ? t(err.message) : t('Courier booking failed')),
        );
    }
  }

  async function bookPathao() {
    if (!pathaoFor || !cityId || !zoneId) return;
    setBooking(true);
    setError(null);
    try {
      await api(`/orders/${pathaoFor.id}/book-courier`, {
        method: 'POST',
        body: { provider: 'pathao', cityId: parseInt(cityId, 10), zoneId: parseInt(zoneId, 10) },
      });
      setPathaoFor(null);
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Courier booking failed'));
    } finally {
      setBooking(false);
    }
  }

  /**
   * Opens WhatsApp with the order summary. Built on click, not during
   * render: window.location.origin does not exist on the server, so a href
   * computed in the markup would differ between the server and the client
   * and trip a hydration mismatch.
   */
  function sendSummary(order: Order) {
    const link = whatsappLink(
      order.buyerPhone,
      orderSummary({
        shopName,
        buyerName: order.buyerName,
        items: order.items,
        codDueTaka: formatTaka(order.codDuePoisha),
        channel: order.channel,
        trackingUrl: order.trackToken
          ? `${window.location.origin}/t/${order.trackToken}`
          : null,
        courier: order.courierBooking
          ? {
              provider: order.courierBooking.provider,
              trackingCode: order.courierBooking.trackingCode,
            }
          : null,
      }),
    );
    if (link) window.open(link, '_blank', 'noopener,noreferrer');
  }

  async function verifyAdvance(order: Order) {
    try {
      await api(`/orders/${order.id}/advance/verify`, { method: 'POST' });
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not update the order'));
    }
  }

  async function setCourier(order: Order, courier: string) {
    try {
      await api(`/orders/${order.id}`, { method: 'PATCH', body: { courier } });
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not update the order'));
    }
  }

  async function setStatus(order: Order, status: OrderStatus) {
    // Rejecting a request never touched stock; confirming one takes it off the shelf.
    if (order.status === 'requested') {
      if (
        status === 'cancelled' &&
        !(await confirm(t('Reject this order request?'), { danger: true }))
      ) {
        return;
      }
      if (
        status === 'pending' &&
        !(await confirm(t('Confirm this order? Stock will drop from the shelf.')))
      ) {
        return;
      }
    } else if (
      (status === 'cancelled' || status === 'returned') &&
      !(await confirm(t('Change the order status? Stock returns to the shelf.'), {
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await api(`/orders/${order.id}`, { method: 'PATCH', body: { status } });
      refresh(filter, sourceFilter);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not update the order'));
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      {/* Suggestions only — a seller can type any courier's name. */}
      <datalist id="courier-names">
        {['Steadfast', 'Pathao', 'RedX', 'Sundarban', 'SA Paribahan', 'Paperfly'].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="font-grotesk text-2xl font-bold">{t('Orders')}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Chat থেকে order — কয়েক tap-এ। দাম আজকের (ছাড় সহ) rate-এ snapshot হয়।
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowShot((v) => !v)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showShot ? (
              t('Close')
            ) : (
              <span className="flex items-center gap-1.5">
                <CameraIcon size={15} />
                {t('From screenshot')}
              </span>
            )}
          </button>
          <button
            onClick={() => setShowForm((v) => !v)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-700"
          >
            {showForm ? t('Close') : t('+ New order')}
          </button>
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {showShot && (
        <div
          tabIndex={0}
          onPaste={(e) => {
            const item = Array.from(e.clipboardData.items).find((i) =>
              i.type.startsWith('image/'),
            );
            const f = item?.getAsFile();
            if (f) parseScreenshot(f);
          }}
          className="mb-6 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center outline-none focus:border-blue-400"
        >
          {parsing ? (
            <p className="text-sm font-semibold text-blue-600">{t('Reading screenshot…')}</p>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-600">
                {t('Paste the chat screenshot here (Ctrl+V) — or upload it')}
              </p>
              <label className="mt-3 inline-block cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">
                {t('Upload image')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) parseScreenshot(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <p className="mt-2 text-xs text-slate-400">
                Messenger / WhatsApp chat → buyer, phone, address, items auto-filled
              </p>
            </>
          )}
        </div>
      )}

      {unmatched.length > 0 && showForm && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t('Not matched to any product:')} {unmatched.join(', ')} —{' '}
          {t('add them manually below')}
        </p>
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
              <>
                <label className="block">
                  <span className={label}>{t('District')}</span>
                  <select value={district} onChange={(e) => setDistrict(e.target.value)} className={field}>
                    <option value="">—</option>
                    {BD_DIVISIONS.map((div) => (
                      <optgroup key={div.division} label={div.division}>
                        {div.districts.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={label}>{t('Thana / upazila')}</span>
                  <input value={thana} onChange={(e) => setThana(e.target.value)} maxLength={60} className={field} />
                </label>
                <label className="block">
                  <span className={label}>{t('Courier')}</span>
                  <input
                    list="courier-names"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    maxLength={40}
                    placeholder={t('e.g. Steadfast')}
                    className={field}
                  />
                </label>
                <label className="block sm:col-span-3">
                  <span className={label}>{t('House / road / area')}</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} className={field} />
                </label>
              </>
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
                      setLines((ls) =>
                        ls.map((l, j) =>
                          j === i ? { ...l, productId: e.target.value, variantId: '' } : l,
                        ),
                      )
                    }
                    className={field}
                  >
                    <option value="">{t('Pick a product…')}</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} —{' '}
                        {p.variants?.length ? `${t('from')} ` : ''}
                        {formatTaka(p.pricePoisha)} (stock {p.stock})
                      </option>
                    ))}
                  </select>
                  {/* Only shown for a product actually sold in variants. */}
                  {(() => {
                    const picked = products.find((x) => x.id === line.productId);
                    if (!picked?.variants?.length) return null;
                    return (
                      <select
                        required
                        value={line.variantId}
                        onChange={(e) =>
                          setLines((ls) =>
                            ls.map((l, j) =>
                              j === i ? { ...l, variantId: e.target.value } : l,
                            ),
                          )
                        }
                        className={`${field} w-44 flex-none`}
                      >
                        <option value="">{t('Choose…')}</option>
                        {picked.variants.map((v) => (
                          <option key={v.id} value={v.id} disabled={v.stock <= 0}>
                            {v.label} — {formatTaka(v.pricePoisha)}
                            {v.stock <= 0 ? ` (${t('sold out')})` : ` (${v.stock})`}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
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
                      aria-label="Remove item"
                    >
                      <XIcon size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLines((ls) => [...ls, { productId: '', variantId: '', qty: '1' }])}
              className="mt-2 text-sm font-medium text-blue-600 hover:underline"
            >
              {t('+ Add item')}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block">
              <span className={label}>{t('Sale date')}</span>
              <input
                type="date"
                value={placedAt}
                max={today()}
                onChange={(e) => setPlacedAt(e.target.value || today())}
                className={field}
              />
              <span className="mt-1 block text-[11px] text-slate-400">
                {t('Backdate a sale you are entering later')}
              </span>
            </label>
            <label className="block sm:col-span-2">
              <span className={label}>{t('Note (optional)')}</span>
              <input
                value={note}
                maxLength={300}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('e.g. bKash advance 500, trxID 9F2K...')}
                className={field}
              />
            </label>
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
              {pickupOff > 0 && (
                <span className="text-[11px] font-semibold text-green-700">
                  −{formatTaka(pickupOff)} {t('pickup discount')}
                </span>
              )}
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
            disabled={busy || grossSubtotal === 0}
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

      {/* One wrapping filter bar: source chips, a divider, then status chips.
          Two fixed rows overflowed the width on a phone. */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {(
          [
            ['', t('All sources')],
            ['dashboard', t('Typed in')],
            ['storefront', t('From storefront')],
          ] as const
        ).map(([value, text]) => (
          <button
            key={value || 'any'}
            onClick={() => setSourceFilter(value)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              sourceFilter === value
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-500'
            }`}
          >
            {text}
          </button>
        ))}

        <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />

        {(['', 'requested', 'pending', 'shipped', 'delivered', 'returned', 'cancelled'] as const).map((s) => (
          <button
            key={s || 'all'}
            onClick={() => setFilter(s)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
              filter === s ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-500'
            }`}
          >
            {s ? t(s) : t('All')}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        {orders === null ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {t('Loading…')}
          </div>
        ) : (
          shownOrders.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              {search.trim() || filter
                ? t('No orders match this filter')
                : t('No orders yet')}
            </div>
          )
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
                  <RiskBadge fraud={o.fraud} t={t} />
                  {o.blocked && (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      {t('Blocked')}
                    </span>
                  )}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold capitalize ${STATUS_STYLES[o.status] ?? 'bg-slate-100 text-slate-500'}`}>
                    {t(o.status)}
                  </span>
                  {o.source === 'storefront' ? (
                    <span className="flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-600">
                      <GlobeIcon size={11} stroke="#7c3aed" />
                      {t('storefront')}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                      <PenIcon size={11} stroke="#64748b" />
                      {t('manual')}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400 capitalize">{t(o.channel)}</span>
                  {o.verification && (
                    <span
                      title={o.verification.reasons.join(' · ')}
                      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        o.verification.verified
                          ? 'bg-green-100 text-green-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      <ShieldIcon size={11} strokeWidth={2.5} />
                      {o.verification.verified ? t('Verified ✓') : t('Awaiting confirmation')}
                    </span>
                  )}
                </p>
                {o.verification && !o.verification.verified && (
                  <p className="mt-1 text-[12px] text-amber-800">
                    {o.verification.reasons.join(' · ')}
                    {' — '}
                    {o.verification.otpRequired && !o.verification.otpVerifiedAt
                      ? t('SMS code not entered yet.')
                      : ''}{' '}
                    {o.verification.advanceRequiredPoisha > 0 && !o.verification.advanceClaim
                      ? t('Advance not submitted yet.')
                      : ''}{' '}
                    {t('Call before booking.')}
                  </p>
                )}
                {o.verification?.advanceClaim && (
                  <div
                    className={`mt-1.5 rounded-lg border px-2.5 py-2 text-[12px] ${
                      o.duplicateAdvance
                        ? 'border-red-300 bg-red-50 text-red-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        {t('Advance claimed')}: {o.verification.advanceClaim.method}{' '}
                        <span className="font-mono font-semibold">
                          {o.verification.advanceClaim.trxId}
                        </span>
                      </span>
                      {o.verification.advanceClaim.verifiedAt ? (
                        <span className="font-semibold text-green-700">
                          {t('money received ✓')}
                        </span>
                      ) : (
                        <button
                          onClick={() => verifyAdvance(o)}
                          className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white"
                        >
                          {t('I received it')}
                        </button>
                      )}
                    </p>
                    {o.duplicateAdvance && (
                      <p className="mt-1 font-semibold">
                        {t('This transaction ID was used on another order — check before shipping.')}
                      </p>
                    )}
                  </div>
                )}
                {o.channel === 'courier' && (o.address || o.district) && (
                  <p className="mt-1 flex items-center gap-1.5 text-[13px] text-slate-600">
                    <MapPinIcon size={13} stroke="#64748b" />
                    {[o.address, o.thana, o.district].filter(Boolean).join(', ')}
                  </p>
                )}
                <p className="mt-1 text-[13px] text-slate-600">
                  {o.items
                    .map(
                      (i) =>
                        `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} ×${i.qty}${
                          i.preOrder ? ' — pre-order' : ''
                        }`,
                    )
                    .join(' · ')}
                </p>
                {o.hasPreOrder && (
                  <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-semibold text-amber-800">
                    {t('Contains a pre-order — do not ship until the stock arrives.')}
                    {(() => {
                      const line = o.items.find((i) => i.preOrder && i.preOrderExpectedAt);
                      return line?.preOrderExpectedAt
                        ? ` ${t('Promised')}: ${formatDate(line.preOrderExpectedAt)}`
                        : '';
                    })()}
                  </p>
                )}
                {o.note && (
                  <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600">
                    {o.note}
                  </p>
                )}
                {o.channel === 'courier' &&
                  !o.courierBooking &&
                  (o.status === 'shipped' || o.status === 'delivered' || o.status === 'returned') && (
                    <p className="mt-1 flex items-center gap-2 text-xs text-slate-600">
                      <TruckIcon size={12} stroke="#64748b" />
                      <span>{t('Courier')}:</span>
                      <input
                        list="courier-names"
                        defaultValue={o.courier ?? ''}
                        placeholder={t('who carried it?')}
                        maxLength={40}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v !== (o.courier ?? '')) setCourier(o, v);
                        }}
                        className="w-36 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs"
                      />
                    </p>
                  )}
                {o.courierBooking && (
                  <p className="mt-1 flex items-center gap-2 text-xs">
                    <span className="flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 font-mono font-semibold text-blue-700">
                      <TruckIcon size={12} stroke="#1d4ed8" />
                      {o.courierBooking.trackingCode}
                    </span>
                    <button
                      onClick={() => {
                        void copyText(o.courierBooking?.trackingUrl ?? '');
                      }}
                      className="font-medium text-slate-500 hover:text-slate-700"
                    >
                      {t('Copy link')}
                    </button>
                    <a
                      href={o.courierBooking.trackingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {t('Track')} <ExternalLinkIcon size={11} className="inline" />
                    </a>
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Subtotal {formatTaka(o.subtotalPoisha)}
                  {o.courierPoisha > 0 && <> · courier {formatTaka(o.courierPoisha)}</>}
                  {o.advancePoisha > 0 && <> · advance {formatTaka(o.advancePoisha)}</>}
                  {' · '}
                  <strong className="text-amber-700">COD {formatTaka(o.codDuePoisha)}</strong>
                  {' · '}
                  {formatDate(o.placedAt ?? o.createdAt)}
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
                {o.status === 'pending' && o.channel === 'courier' && !o.courierBooking && (
                  <>
                    <button
                      onClick={() =>
                        couriers.steadfast
                          ? bookCourier(o)
                          : setError(
                              t('Steadfast is not connected — add API keys in Shop settings'),
                            )
                      }
                      className={`rounded-lg px-3 py-1 text-xs font-semibold text-white ${
                        couriers.steadfast
                          ? 'bg-slate-900 hover:bg-slate-700'
                          : 'bg-slate-400 hover:bg-slate-500'
                      }`}
                      title={couriers.steadfast ? '' : t('Not connected')}
                    >
                      <span className="flex items-center gap-1.5"><TruckIcon size={13} stroke="#ffffff" />Steadfast</span>
                    </button>
                    <button
                      onClick={() =>
                        couriers.pathao
                          ? openPathao(o)
                          : setError(
                              t('Pathao is not connected — add credentials in Shop settings'),
                            )
                      }
                      className={`rounded-lg px-3 py-1 text-xs font-semibold text-white ${
                        couriers.pathao
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-rose-300 hover:bg-rose-400'
                      }`}
                      title={couriers.pathao ? '' : t('Not connected')}
                    >
                      <span className="flex items-center gap-1.5"><TruckIcon size={13} stroke="#ffffff" />Pathao</span>
                    </button>
                  </>
                )}
                <button
                  onClick={() => toggleBlock(o)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    o.blocked
                      ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                      : 'border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-red-600'
                  }`}
                >
                  {o.blocked ? t('Unblock') : t('Block')}
                </button>
                {/* The message the seller used to retype for every order.
                    Only offered when the buyer's number can take it. */}
                {whatsappNumber(o.buyerPhone) && (
                  <button
                    onClick={() => sendSummary(o)}
                    className="rounded-lg bg-[#25D366] px-3 py-1 text-xs font-semibold text-white"
                  >
                    {t('Send summary')}
                  </button>
                )}
                {o.trackToken && (
                  <button
                    onClick={() =>
                      void copyText(`${window.location.origin}/t/${o.trackToken}`)
                    }
                    className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                  >
                    {t('Copy tracking link')}
                  </button>
                )}
                {(NEXT_ACTIONS[o.status] ?? []).map((next) => (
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
                    {t(next)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Pathao booking dialog: recipient city + zone */}
      {pathaoFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <p className="flex items-center gap-2 font-semibold">
              <TruckIcon size={16} stroke="#e11d48" />
              {t('Book with Pathao')}
            </p>
            <p className="mt-0.5 text-sm text-slate-500">
              {pathaoFor.buyerName} · {pathaoFor.address}
            </p>
            <label className="mt-4 block">
              <span className="mb-1 block text-xs font-medium text-slate-600">{t('Recipient city')}</span>
              <select
                value={cityId}
                onChange={(e) => pickCity(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">{cities.length ? t('Pick a city…') : t('Loading…')}</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-medium text-slate-600">{t('Recipient zone')}</span>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                disabled={!cityId}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
              >
                <option value="">{cityId && !zones.length ? t('Loading…') : t('Pick a zone…')}</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setPathaoFor(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600"
              >
                {t('Cancel')}
              </button>
              <button
                onClick={bookPathao}
                disabled={booking || !cityId || !zoneId}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {booking ? t('Booking…') : t('Book parcel')}
              </button>
            </div>
          </div>
        </div>
      )}
      {dialog}
    </div>
  );
}
