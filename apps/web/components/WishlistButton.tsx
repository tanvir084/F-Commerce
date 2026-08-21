'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  customerApi,
  getCustomerToken,
} from '@/lib/customer-api';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';

/** Filled when saved, outline when not. */
function Heart({ filled }: { filled: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <path
        d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8z"
        fill={filled ? '#e11d48' : 'none'}
        stroke="#e11d48"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Save-for-later. Needs an account (that is what a price-drop alert is sent
 * to), so a signed-out buyer is pointed at the account page rather than shown
 * a button that cannot work.
 */
export function WishlistButton({
  shopSlug,
  productId,
  lang,
}: {
  shopSlug: string;
  productId: string;
  lang: ThemeLang;
}) {
  const S = storefrontStrings(lang);
  const [signedIn, setSignedIn] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!getCustomerToken(shopSlug)) return;
    customerApi<Array<{ productId: string }>>(shopSlug, '/wishlist')
      .then((items) => {
        setSignedIn(true);
        setSaved(items.some((i) => i.productId === productId));
      })
      .catch(() => setSignedIn(false));
  }, [shopSlug, productId]);

  if (!signedIn) {
    return (
      <Link
        href={`/s/${shopSlug}/account`}
        className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-[13px] font-semibold text-slate-600"
      >
        <Heart filled={false} />
        {S.saveForLater}
      </Link>
    );
  }

  async function toggle() {
    setBusy(true);
    const next = !saved;
    try {
      await customerApi(shopSlug, `/wishlist/${productId}`, {
        method: next ? 'POST' : 'DELETE',
      });
      setSaved(next);
    } catch {
      /* leave the button as it was */
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] font-semibold disabled:opacity-60 ${
        saved ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-600'
      }`}
    >
      <Heart filled={saved} />
      {saved ? S.savedToWishlist : S.saveForLater}
    </button>
  );
}
