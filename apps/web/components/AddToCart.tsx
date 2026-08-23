'use client';

import { useState } from 'react';
import Link from 'next/link';
import { addToCart } from '@/lib/cart';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { BagIcon } from '@/components/icons';

/**
 * Adds this product to the basket. Sits beside "order now" rather than
 * replacing it: a one-item buyer should never be forced through a cart.
 */
export function AddToCart({
  shopSlug,
  productId,
  variantId,
  name,
  variantLabel,
  pricePoisha,
  image,
  disabled,
  lang,
}: {
  shopSlug: string;
  productId: string;
  variantId?: string;
  name: string;
  variantLabel?: string;
  pricePoisha: number;
  image?: string;
  disabled?: boolean;
  lang: ThemeLang;
}) {
  const S = storefrontStrings(lang);
  const [added, setAdded] = useState(false);

  function add() {
    addToCart(shopSlug, {
      productId,
      variantId,
      qty: 1,
      name,
      variantLabel,
      pricePoisha,
      image,
    });
    setAdded(true);
  }

  if (added) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-green-300 bg-green-50 px-3.5 py-2.5">
        <span className="flex-1 text-[13px] font-semibold text-green-800">
          {S.addedToCart}
        </span>
        <Link
          href={`/s/${shopSlug}/cart`}
          className="rounded-lg bg-green-700 px-3 py-1.5 text-[12px] font-bold text-white"
        >
          {S.viewCart}
        </Link>
        <button
          type="button"
          onClick={() => setAdded(false)}
          className="text-[12px] font-semibold text-slate-500 underline"
        >
          {S.keepShopping}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={add}
      className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-50"
    >
      <BagIcon size={15} stroke="#334155" strokeWidth={2.2} />
      {S.addToCart}
    </button>
  );
}
