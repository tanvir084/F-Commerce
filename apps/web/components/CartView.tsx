'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CartLine,
  cartCount,
  cartSubtotal,
  readCart,
  removeLine,
  setQty,
} from '@/lib/cart';
import { nIn, storefrontStrings, takaIn } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { OrderForm } from '@/components/OrderForm';
import { BagIcon, MinusIcon, PlusIcon } from '@/components/icons';

/**
 * The basket, then the same checkout the product page uses. Client-side
 * because the basket lives in this browser's storage — the server has no
 * idea what a guest put in it.
 */
export function CartView({
  shopSlug,
  shopName,
  shopPhone,
  courierFees,
  pickupPoint,
  pickupDiscountPoisha,
  advancePayment,
  lang,
  accent,
  accentText,
  headerBg,
  headerText,
}: {
  shopSlug: string;
  shopName: string;
  shopPhone: string;
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
  pickupPoint: string | null;
  pickupDiscountPoisha: number;
  advancePayment?: {
    bkash: string | null;
    nagad: string | null;
    instructions: string | null;
  } | null;
  lang: ThemeLang;
  accent: string;
  accentText: string;
  headerBg: string;
  headerText: string;
}) {
  const S = storefrontStrings(lang);
  // null until mounted: reading storage during render would not match the
  // server's HTML.
  const [lines, setLines] = useState<CartLine[] | null>(null);

  useEffect(() => {
    const sync = () => setLines(readCart(shopSlug));
    sync();
    // Another tab, or the add-to-cart button on this page.
    window.addEventListener('storage', sync);
    window.addEventListener('fc-cart', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('fc-cart', sync);
    };
  }, [shopSlug]);

  const header = (
    <header
      className="flex items-center gap-3 px-5 py-4"
      style={{ background: headerBg, color: headerText }}
    >
      <Link href={`/s/${shopSlug}`} className="text-sm font-semibold opacity-90">
        {S.backToShop}
      </Link>
      <span className="font-grotesk ml-auto flex items-center gap-1.5 text-sm font-bold">
        <BagIcon size={15} stroke={headerText} strokeWidth={2.2} />
        {S.cartTitle}
      </span>
    </header>
  );

  if (lines === null) {
    return (
      <>
        {header}
        <p className="py-16 text-center text-sm text-slate-400">{S.placing}</p>
      </>
    );
  }

  if (lines.length === 0) {
    return (
      <>
        {header}
        <div className="px-5 py-16 text-center">
          <p className="font-baloo text-lg font-bold text-slate-700">{S.cartEmpty}</p>
          <p className="mx-auto mt-1.5 max-w-xs text-[13px] leading-5 text-slate-500">
            {S.cartEmptyHint}
          </p>
          <Link
            href={`/s/${shopSlug}`}
            className="mt-5 inline-block rounded-xl px-5 py-2.5 text-sm font-bold"
            style={{ background: accent, color: accentText }}
          >
            {S.backToShop}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="flex flex-col gap-5 px-4 py-5">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <p className="border-b border-slate-100 px-4 py-3 text-[12px] font-semibold text-slate-500">
            {S.cartItems(nIn(lang, cartCount(lines)))}
          </p>
          {lines.map((l) => (
            <div
              key={`${l.productId}-${l.variantId ?? ''}`}
              className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-0"
            >
              <span className="flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-blue-50 to-blue-100">
                {l.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={l.image} alt={l.name} className="h-full w-full object-cover" />
                ) : (
                  <BagIcon size={20} stroke="#60a5fa" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold">{l.name}</span>
                {l.variantLabel && (
                  <span className="block text-[12px] text-slate-500">{l.variantLabel}</span>
                )}
                <span className="font-baloo block text-sm font-bold">
                  {takaIn(lang, l.pricePoisha * l.qty)}
                </span>
              </span>
              <span className="flex flex-none items-center gap-2">
                <span className="flex items-center gap-2 rounded-xl border border-slate-200 px-1.5 py-1">
                  <button
                    type="button"
                    aria-label="−"
                    onClick={() =>
                      setLines(
                        setQty(shopSlug, { productId: l.productId, variantId: l.variantId }, l.qty - 1),
                      )
                    }
                    className="px-1 text-slate-500"
                  >
                    <MinusIcon size={14} strokeWidth={2.5} />
                  </button>
                  <span className="font-baloo w-5 text-center text-sm font-bold">
                    {nIn(lang, l.qty)}
                  </span>
                  <button
                    type="button"
                    aria-label="+"
                    onClick={() =>
                      setLines(
                        setQty(shopSlug, { productId: l.productId, variantId: l.variantId }, l.qty + 1),
                      )
                    }
                    className="px-1 text-slate-500"
                  >
                    <PlusIcon size={14} strokeWidth={2.5} />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setLines(removeLine(shopSlug, { productId: l.productId, variantId: l.variantId }))
                  }
                  className="text-[11px] font-semibold text-slate-400 underline"
                >
                  {S.cartRemove}
                </button>
              </span>
            </div>
          ))}
        </section>

        <OrderForm
          shopSlug={shopSlug}
          cart={lines}
          // Unused in cart mode, but the form still wants a product identity.
          productId={lines[0].productId}
          unitPricePoisha={cartSubtotal(lines)}
          pickupDiscountPoisha={pickupDiscountPoisha}
          courierFees={courierFees}
          pickupPoint={pickupPoint}
          shopPhone={shopPhone}
          lang={lang}
          accent={accent}
          accentText={accentText}
          advancePayment={advancePayment}
        />

        <footer className="font-grotesk border-t border-slate-200 pt-4 text-center text-[11px] uppercase tracking-[0.08em] text-slate-400">
          {shopName}
        </footer>
      </div>
    </>
  );
}
