'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cartCount, readCart } from '@/lib/cart';
import { nIn, storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { BagIcon } from '@/components/icons';

/**
 * Bag link with a live count. Renders nothing until the basket is known —
 * reading storage during render would not match the server's HTML, and an
 * empty bag is not worth a control.
 */
export function CartLink({
  shopSlug,
  lang,
  accent,
  accentText,
}: {
  shopSlug: string;
  lang: ThemeLang;
  accent: string;
  accentText: string;
}) {
  const S = storefrontStrings(lang);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const sync = () => setCount(cartCount(readCart(shopSlug)));
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('fc-cart', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('fc-cart', sync);
    };
  }, [shopSlug]);

  if (count === 0) return null;

  return (
    <Link
      href={`/s/${shopSlug}/cart`}
      className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-bold shadow-sm"
      style={{ background: accent, color: accentText }}
    >
      <BagIcon size={15} stroke={accentText} strokeWidth={2.2} />
      {S.viewCart} · {nIn(lang, count)}
    </Link>
  );
}
