'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { nIn, storefrontStrings, takaIn } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { MapPinIcon, MinusIcon, PlusIcon } from '@/components/icons';
import { trackPixel } from '@/components/FacebookPixel';
import { BD_DIVISIONS, areaForDistrict } from '@/lib/bd-geo';
import { OrderVerification } from '@/components/OrderVerification';
import { CartLine, cartSubtotal, clearCart, toOrderItems } from '@/lib/cart';
import {
  CustomerProfile,
  customerApi,
  getCustomerToken,
} from '@/lib/customer-api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const MAX_QTY = 20;

interface Props {
  shopSlug: string;
  /**
   * A basket. When present the form checks out every line and hides the
   * quantity stepper and variant picker, which belong to a single product.
   */
  cart?: CartLine[];
  productId: string;
  /** Fallback price for a product with no variants. */
  unitPricePoisha: number;
  options?: Array<{ name: string; values: string[] }>;
  variants?: Array<{
    id: string;
    values: string[];
    label: string;
    pricePoisha: number;
    inStock: boolean;
  }>;
  pickupDiscountPoisha: number;
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
  pickupPoint: string | null;
  shopPhone: string;
  lang: ThemeLang;
  accent: string;
  accentText: string;
  advancePayment?: {
    bkash: string | null;
    nagad: string | null;
    instructions: string | null;
  } | null;
}

interface OrderResult {
  orderId: string;
  codDuePoisha: number;
  /** Set when the shop's RTO shield wants the buyer to prove intent. */
  verification: { otpRequired: boolean; advanceRequiredPoisha: number } | null;
}

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500';
const labelCls = 'text-xs font-semibold text-slate-500';

export function OrderForm({
  shopSlug,
  cart,
  productId,
  unitPricePoisha,
  options = [],
  variants = [],
  pickupDiscountPoisha,
  courierFees,
  pickupPoint,
  shopPhone,
  lang,
  accent,
  accentText,
  advancePayment,
}: Props) {
  const S = storefrontStrings(lang);
  const [qty, setQty] = useState(1);
  // Preselect the first variant that is actually available, so a buyer who
  // just taps "order" is never blocked on a sold-out default.
  const [variantId, setVariantId] = useState<string>(
    () => variants.find((v) => v.inStock)?.id ?? variants[0]?.id ?? '',
  );
  const chosen = variants.find((v) => v.id === variantId) ?? null;
  const isCart = (cart?.length ?? 0) > 0;
  const effectivePricePoisha = chosen?.pricePoisha ?? unitPricePoisha;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [channel, setChannel] = useState<'courier' | 'pickup'>('courier');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  // The fee tier follows the district: only Dhaka district is "inside".
  const area: 'inside' | 'outside' = district ? areaForDistrict(district) : 'inside';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<OrderResult | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [dismissedAccount, setDismissedAccount] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; discountPoisha: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);

  // A coupon is priced against one variant. Switching option would leave the
  // shown discount stale — the server recomputes on submit, so the two would
  // disagree on screen. Clear it and ask for a re-check instead.
  useEffect(() => {
    setCoupon((applied) => {
      if (applied) setCouponMsg(S.couponRecheck);
      return null;
    });
    // Only on a genuine variant switch; S is stable for a given language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variantId]);

  // A logged-in buyer should never retype what the shop already knows.
  useEffect(() => {
    if (!getCustomerToken(shopSlug)) return;
    customerApi<CustomerProfile>(shopSlug, '/me')
      .then((me) => {
        setSignedIn(true);
        setName((v) => v || me.name);
        setPhone((v) => v || me.phone);
        setAddress((v) => v || me.address || '');
      })
      .catch(() => setSignedIn(false));
  }, [shopSlug]);

  const totals = useMemo(() => {
    // A basket prices itself; a single product uses the picked variant.
    const goods = isCart
      ? cartSubtotal(cart!)
      : effectivePricePoisha * qty;
    const pickupOff = channel === 'pickup' ? pickupDiscountPoisha * qty : 0;
    const couponOff = coupon?.discountPoisha ?? 0;
    const subtotal = Math.max(0, goods - pickupOff - couponOff);
    const courier =
      channel === 'pickup'
        ? 0
        : area === 'outside'
          ? courierFees.outsideDhakaPoisha
          : courierFees.insideDhakaPoisha;
    return { pickupOff, couponOff, subtotal, courier, cod: subtotal + courier };
  }, [qty, channel, area, effectivePricePoisha, pickupDiscountPoisha, courierFees, coupon]);

  /**
   * If the buyer typed a valid phone but leaves without ordering, tell the
   * shop so they can follow up with a call. Sent on page-hide (the only event
   * that reliably fires on mobile) and only while the order is unfinished.
   */
  useEffect(() => {
    const capture = () => {
      if (done || busy) return;
      if (!/^01\d{9}$/.test(phone.trim())) return;

      const payload = JSON.stringify({
        productId,
        phone: phone.trim(),
        qty,
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      const url = `${API_URL}/public/shops/${encodeURIComponent(shopSlug)}/abandoned`;

      // sendBeacon survives the page going away; fetch often does not.
      if (navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
      } else {
        void fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => undefined);
      }
    };

    const onHide = () => {
      if (document.visibilityState === 'hidden') capture();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [shopSlug, productId, phone, name, qty, done, busy]);

  /** A coupon is quoted against the current quantity, so re-check on change. */
  useEffect(() => {
    if (coupon) {
      setCoupon(null);
      setCouponMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty]);

  async function applyCoupon() {
    const code = couponInput.trim();
    if (!code) return;
    setCouponBusy(true);
    setCouponMsg(null);
    try {
      const res = await fetch(
        `${API_URL}/public/shops/${encodeURIComponent(shopSlug)}/coupons/preview`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            ...(isCart ? { items: toOrderItems(cart!) } : { productId }),
            // The coupon is priced on the chosen variant, so a percentage is
            // taken off what the buyer is actually paying.
            ...(isCart
              ? { items: toOrderItems(cart!) }
              : variantId
                ? { variantId }
                : {}),
            qty,
            ...(/^01\d{9}$/.test(phone.trim()) ? { phone: phone.trim() } : {}),
          }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        setCouponMsg(res.status === 429 ? S.tooManyRequests : S.orderFailed);
        return;
      }
      if (!body.valid) {
        setCoupon(null);
        setCouponMsg(body.message ?? S.orderFailed);
        return;
      }
      setCoupon({ code: body.code, discountPoisha: body.discountPoisha });
      setCouponMsg(null);
    } catch {
      setCouponMsg(S.orderFailed);
    } finally {
      setCouponBusy(false);
    }
  }

  async function submit() {
    setError(null);
    if (!name.trim()) return setError(S.nameRequired);
    if (!/^01\d{9}$/.test(phone.trim())) return setError(S.phoneInvalid);
    if (variants.length > 0 && !chosen?.inStock) return setError(S.stockOutNotice);
    if (channel === 'courier' && (!district || !thana.trim())) return setError(S.placeRequired);
    if (channel === 'courier' && !address.trim()) return setError(S.addressRequired);

    setBusy(true);
    try {
      const res = await fetch(
        `${API_URL}/public/shops/${encodeURIComponent(shopSlug)}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(isCart ? {} : { productId, qty }),
            buyerName: name.trim(),
            buyerPhone: phone.trim(),
            channel,
            ...(variantId ? { variantId } : {}),
            ...(channel === 'courier' ? { area, district, thana: thana.trim() } : {}),
            ...(address.trim() ? { address: address.trim() } : {}),
            ...(coupon ? { couponCode: coupon.code } : {}),
          }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 403) return setError(S.blockedNotice);
        const msg: string = Array.isArray(body?.message)
          ? body.message.join(' ')
          : (body?.message ?? '');
        if (res.status === 429) setError(S.tooManyRequests);
        else if (msg.includes('Stock out')) setError(S.stockOutNotice);
        else if (msg.includes('Not enough stock')) setError(S.notEnoughStock);
        else if (msg.includes('Address is required')) setError(S.addressRequired);
        else if (msg.includes('buyerPhone')) setError(S.phoneInvalid);
        else if (coupon && msg.toLowerCase().includes('coupon')) {
          // The code stopped qualifying between preview and submit.
          setCoupon(null);
          setError(msg);
        } else setError(S.orderFailed);
        return;
      }
      if (!body?.orderId) {
        // The order may well have been created; never crash the page on the
        // way to the confirmation screen.
        setError(S.orderMaybePlaced);
        return;
      }
      // The order exists now; keeping the basket would let a refresh
      // re-submit the same goods.
      if (isCart) clearCart(shopSlug);
      setDone({
        orderId: body.orderId,
        codDuePoisha: body.codDuePoisha ?? 0,
        verification: body.verification ?? null,
      });
      // Retargeting signal — no-op unless the shop configured a pixel.
      trackPixel('Purchase', {
        content_ids: [productId],
        content_type: 'product',
        value: (body.codDuePoisha ?? 0) / 100,
        currency: 'BDT',
        num_items: qty,
      });
    } catch {
      setError(S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className="rounded-2xl border border-green-200 bg-green-50 p-6 text-center shadow-sm">
        <p className="font-baloo text-lg font-bold text-green-800">{S.orderReceivedTitle}</p>
        <p className="mt-1.5 text-[13px] leading-5 text-green-900">{S.orderReceivedBody}</p>
        <div className="mt-4 rounded-xl border border-green-200 bg-white px-4 py-3 text-sm">
          <p className="flex justify-between">
            <span className="text-slate-500">{S.orderIdLabel}</span>
            <span className="font-mono font-semibold">
              #{(done.orderId ?? '').slice(-6).toUpperCase() || '—'}
            </span>
          </p>
          <p className="mt-1.5 flex justify-between">
            <span className="text-slate-500">{S.codTotal}</span>
            <span className="font-baloo font-bold">{takaIn(lang, done.codDuePoisha)}</span>
          </p>
        </div>
        {done.verification && (
          <OrderVerification
            shopSlug={shopSlug}
            orderId={done.orderId}
            phone={phone}
            otpRequired={done.verification.otpRequired}
            advanceRequiredPoisha={done.verification.advanceRequiredPoisha}
            advancePayment={advancePayment}
            lang={lang}
            accent={accent}
            accentText={accentText}
          />
        )}

        <a
          href={`tel:${shopPhone}`}
          className="mt-4 inline-block rounded-xl px-5 py-2.5 text-sm font-bold"
          style={{ background: accent, color: accentText }}
        >
          {S.callShop} · {shopPhone}
        </a>

        {/* The optional advance block is redundant when the shield already
            required one above. */}
        {!done.verification?.advanceRequiredPoisha &&
          advancePayment && (advancePayment.bkash || advancePayment.nagad) && (
          <div className="mt-4 rounded-xl border border-green-200 bg-white px-4 py-3 text-left">
            <p className="text-[13px] font-bold text-slate-800">{S.advanceTitle}</p>
            <p className="mt-0.5 text-[12px] leading-4 text-slate-500">{S.advanceBody}</p>
            <div className="mt-2 flex flex-col gap-1 text-[13px]">
              {advancePayment.bkash && (
                <a href={`tel:${advancePayment.bkash}`} className="font-semibold text-pink-700">
                  bKash: {advancePayment.bkash}
                </a>
              )}
              {advancePayment.nagad && (
                <a href={`tel:${advancePayment.nagad}`} className="font-semibold text-orange-700">
                  Nagad: {advancePayment.nagad}
                </a>
              )}
            </div>
            {advancePayment.instructions && (
              <p className="mt-1.5 text-[12px] leading-4 text-slate-600">
                {advancePayment.instructions}
              </p>
            )}
          </div>
        )}

        {!signedIn && !dismissedAccount && (
          <div className="mt-4 rounded-xl border border-green-200 bg-white px-4 py-4">
            <p className="text-[13px] font-bold text-slate-800">{S.trackOrdersTitle}</p>
            <p className="mt-1 text-[12px] leading-4 text-slate-500">
              {S.trackOrdersBody}
            </p>
            <div className="mt-3 flex gap-2">
              <Link
                href={`/s/${shopSlug}/account`}
                className="flex-1 rounded-xl px-3 py-2.5 text-center text-[13px] font-bold"
                style={{ background: accent, color: accentText }}
              >
                {S.createAccount}
              </Link>
              <button
                type="button"
                onClick={() => setDismissedAccount(true)}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-[13px] font-semibold text-slate-500"
              >
                {S.notNow}
              </button>
            </div>
          </div>
        )}
        {signedIn && (
          <Link
            href={`/s/${shopSlug}/orders`}
            className="mt-4 block text-[13px] font-semibold text-green-800 underline"
          >
            {S.myOrders}
          </Link>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="font-baloo text-base font-bold">{S.orderTitle}</p>

      <div className="mt-4 flex flex-col gap-3.5">
        {/* Variant picker — one row per option axis. Sold-out values stay
            visible but unpickable, so the buyer sees what exists. */}
        {!isCart && variants.length > 0 &&
          options.map((option, axis) => (
            <div key={option.name} className="flex flex-col gap-1.5">
              <span className={labelCls}>{S.chooseOption(option.name)}</span>
              <div className="flex flex-wrap gap-2">
                {option.values.map((value) => {
                  // A value is pickable if some in-stock variant uses it
                  // alongside what is already chosen on the other axis.
                  const candidate = variants.find(
                    (v) =>
                      v.values[axis] === value &&
                      (chosen === null ||
                        v.values.every((val, i) => i === axis || val === chosen.values[i])),
                  );
                  const available = candidate?.inStock ?? false;
                  const active = chosen?.values[axis] === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={!candidate}
                      onClick={() => candidate && setVariantId(candidate.id)}
                      className={`rounded-xl border px-3.5 py-2 text-[13px] font-semibold ${
                        active
                          ? 'border-blue-500 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600'
                      } ${available ? '' : 'opacity-50 line-through'}`}
                    >
                      {value}
                      {!available && ` · ${S.optionSoldOut}`}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

        {/* Quantity stepper — a basket carries its own per-line quantities. */}
        {!isCart && (
        <div className="flex items-center justify-between">
          <span className={labelCls}>{S.qtyLabel}</span>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 px-2 py-1">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Decrease quantity"
            >
              <MinusIcon size={15} strokeWidth={2.5} />
            </button>
            <span className="w-8 text-center text-sm font-bold">{nIn(lang, qty)}</span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Increase quantity"
            >
              <PlusIcon size={15} strokeWidth={2.5} />
            </button>
          </div>
        </div>
        )}

        <label className="flex flex-col gap-1">
          <span className={labelCls}>{S.yourName}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            className={inputCls}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={labelCls}>{S.phoneLabel}</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="01XXXXXXXXX"
            maxLength={11}
            className={inputCls}
          />
        </label>

        {/* Delivery method */}
        <div className="flex flex-col gap-1.5">
          <span className={labelCls}>{S.deliveryMethod}</span>
          <div className="flex overflow-hidden rounded-xl border border-slate-200 text-sm font-semibold">
            {(['courier', 'pickup'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setChannel(c)}
                className="flex-1 px-3 py-2.5"
                style={
                  channel === c
                    ? { background: accent, color: accentText }
                    : { background: '#ffffff', color: '#64748b' }
                }
              >
                {c === 'courier' ? S.courierOpt : S.pickupOpt}
              </button>
            ))}
          </div>
        </div>

        {channel === 'courier' ? (
          <>
            {/* District drives the fee and is the one field a courier cannot
                guess; thana narrows it; the street line is the rest. */}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className={labelCls}>{S.districtLabel}</span>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className={inputCls}
                >
                  <option value="">{S.districtPick}</option>
                  {BD_DIVISIONS.map((div) => (
                    <optgroup key={div.division} label={div.division}>
                      {div.districts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className={labelCls}>{S.thanaLabel}</span>
                <input
                  value={thana}
                  onChange={(e) => setThana(e.target.value)}
                  maxLength={60}
                  placeholder={S.thanaPlaceholder}
                  className={inputCls}
                />
              </label>
            </div>
            {district && (
              <p className="text-[12px] font-semibold text-slate-600">
                {S.courierFeeFor(
                  district,
                  takaIn(
                    lang,
                    area === 'inside'
                      ? courierFees.insideDhakaPoisha
                      : courierFees.outsideDhakaPoisha,
                  ),
                )}
              </p>
            )}
            <label className="flex flex-col gap-1">
              <span className={labelCls}>{S.streetLabel}</span>
              <textarea
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={400}
                rows={2}
                placeholder={S.streetPlaceholder}
                className={inputCls}
              />
            </label>
          </>
        ) : (
          pickupPoint && (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] text-slate-600">
              <MapPinIcon size={14} stroke="#64748b" />
              {pickupPoint}
            </p>
          )
        )}

        {/* Coupon */}
        <div className="flex flex-col gap-1.5">
          <span className={labelCls}>{S.couponLabel}</span>
          {coupon ? (
            <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.5">
              <span className="font-mono text-[13px] font-bold text-green-800">
                {coupon.code}
              </span>
              <span className="text-[13px] text-green-700">
                −{takaIn(lang, coupon.discountPoisha)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCoupon(null);
                  setCouponInput('');
                }}
                className="ml-auto text-[12px] font-semibold text-slate-500 hover:text-red-600"
              >
                {S.removeCoupon}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder={S.couponPlaceholder}
                maxLength={24}
                className={`${inputCls} uppercase`}
              />
              <button
                type="button"
                onClick={applyCoupon}
                disabled={couponBusy || !couponInput.trim()}
                className="flex-none rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"
              >
                {S.applyCoupon}
              </button>
            </div>
          )}
          {couponMsg && (
            <p className="text-[12px] font-medium text-red-600">{couponMsg}</p>
          )}
        </div>

        {/* Totals */}
        <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-[13px]">
          <p className="flex justify-between text-slate-600">
            <span>
              {S.subtotal} ({nIn(lang, qty)} × {takaIn(lang, unitPricePoisha)})
            </span>
            <span>{takaIn(lang, effectivePricePoisha * qty)}</span>
          </p>
          {totals.pickupOff > 0 && (
            <p className="mt-1 flex justify-between text-green-700">
              <span>{S.pickupDiscountLabel}</span>
              <span>−{takaIn(lang, totals.pickupOff)}</span>
            </p>
          )}
          {totals.couponOff > 0 && (
            <p className="mt-1 flex justify-between text-green-700">
              <span>
                {S.couponDiscount} ({coupon?.code})
              </span>
              <span>−{takaIn(lang, totals.couponOff)}</span>
            </p>
          )}
          <p className="mt-1 flex justify-between text-slate-600">
            <span>{S.courierFee}</span>
            <span>{takaIn(lang, totals.courier)}</span>
          </p>
          <p className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
            <span>{S.codTotal}</span>
            <span className="font-baloo">{takaIn(lang, totals.cod)}</span>
          </p>
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="rounded-xl px-4 py-3 text-sm font-bold shadow-md disabled:opacity-60"
          style={{ background: accent, color: accentText }}
        >
          {busy ? S.placing : `${S.placeOrder} — ${takaIn(lang, totals.cod)}`}
        </button>
        <p className="text-center text-[11px] text-slate-400">{S.priceNote}</p>
      </div>
    </section>
  );
}
