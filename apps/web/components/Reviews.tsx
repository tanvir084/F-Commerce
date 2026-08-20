'use client';

import { useEffect, useState } from 'react';
import { storefrontStrings } from '@/lib/storefront-i18n';
import { nIn } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { CheckIcon } from '@/components/icons';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

interface Review {
  id: string;
  rating: number;
  text: string | null;
  buyerName: string;
  phoneMasked: string;
  createdAt: string;
}

/** Filled stars up to `value`, hollow after — no icon font needed. */
function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} width={size} height={size} viewBox="0 0 24 24">
          <path
            d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
            fill={n <= Math.round(value) ? '#f59e0b' : 'none'}
            stroke="#f59e0b"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
}

/**
 * Reviews a buyer can trust: the API refuses any review from a phone that
 * did not order this product from this shop, so there is nothing to fake.
 */
export function Reviews({
  shopSlug,
  productId,
  lang,
  accent,
  accentText,
}: {
  shopSlug: string;
  productId: string;
  lang: ThemeLang;
  accent: string;
  accentText: string;
}) {
  const S = storefrontStrings(lang);
  const [data, setData] = useState<{
    average: number | null;
    count: number;
    reviews: Review[];
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ phone: '', rating: 5, text: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const url = `${API_URL}/public/shops/${encodeURIComponent(shopSlug)}/products/${productId}/reviews`;

  const load = () =>
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => setData(body ?? { average: null, count: 0, reviews: [] }))
      .catch(() => setData({ average: null, count: 0, reviews: [] }));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  async function submit() {
    setError(null);
    if (!/^01\d{9}$/.test(form.phone.trim())) return setError(S.phoneInvalid);

    setBusy(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: form.phone.trim(),
          rating: form.rating,
          ...(form.text.trim() ? { text: form.text.trim() } : {}),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          typeof body?.message === 'string' ? body.message : S.orderFailed,
        );
        return;
      }
      setDone(true);
      setOpen(false);
      await load();
    } catch {
      setError(S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-baloo text-base font-bold">{S.reviewsTitle}</p>
        {data.count > 0 ? (
          <span className="flex items-center gap-2">
            <Stars value={data.average ?? 0} />
            <span className="text-[13px] font-semibold">
              {nIn(lang, data.average ?? 0)}
            </span>
            <span className="text-[12px] text-slate-500">
              ({nIn(lang, data.count)})
            </span>
          </span>
        ) : (
          <span className="text-[13px] text-slate-500">{S.noReviews}</span>
        )}
        {!open && !done && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-semibold text-slate-700"
          >
            {S.writeReview}
          </button>
        )}
      </div>

      {done && (
        <p className="mt-3 rounded-xl bg-green-50 px-3.5 py-2.5 text-[13px] font-semibold text-green-800">
          {S.reviewThanks}
        </p>
      )}

      {open && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4">
          <p className="text-[12px] leading-4 text-slate-500">{S.reviewOnlyBuyers}</p>

          {/* One row of five stars; clicking the nth sets the rating. */}
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setForm({ ...form, rating: n })}
                  aria-label={`${n} / 5`}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24">
                    <path
                      d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
                      fill={n <= form.rating ? '#f59e0b' : 'none'}
                      stroke="#f59e0b"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              ))}
            </span>
          </div>

          <input
            value={form.phone}
            onChange={(e) =>
              setForm({ ...form, phone: e.target.value.replace(/[^\d]/g, '') })
            }
            inputMode="numeric"
            placeholder="01XXXXXXXXX"
            maxLength={11}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
          <textarea
            value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
            rows={2}
            maxLength={500}
            placeholder={S.reviewPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
          {error && <p className="text-[12px] font-medium text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-60"
              style={{ background: accent, color: accentText }}
            >
              {busy ? S.placing : S.submitReview}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600"
            >
              {S.removeCoupon}
            </button>
          </div>
        </div>
      )}

      {data.reviews.length > 0 && (
        <ul className="mt-4 flex flex-col divide-y divide-slate-100">
          {data.reviews.map((review) => (
            <li key={review.id} className="py-3">
              <div className="flex items-center gap-2">
                <Stars value={review.rating} size={13} />
                <span className="text-[13px] font-semibold">{review.buyerName}</span>
                <span className="flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-700">
                  <CheckIcon size={9} strokeWidth={3.5} stroke="#15803d" />
                  {S.verifiedBuyer}
                </span>
                <span className="ml-auto font-mono text-[10px] text-slate-400">
                  {review.phoneMasked}
                </span>
              </div>
              {review.text && (
                <p className="mt-1 text-[13px] leading-5 text-slate-700">{review.text}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
