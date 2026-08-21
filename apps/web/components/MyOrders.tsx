'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CustomerOrder,
  CustomerProfile,
  clearCustomerToken,
  customerApi,
  getCustomerToken,
} from '@/lib/customer-api';
import { storefrontStrings, takaIn } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { ExternalLinkIcon, TruckIcon } from '@/components/icons';

interface WishlistEntry {
  productId: string;
  name: string;
  pricePoisha: number;
  priceAtAddPoisha: number;
  droppedByPoisha: number;
  inStock: boolean;
  image: string | null;
}

interface Props {
  slug: string;
  lang: ThemeLang;
  accent: string;
  accentText: string;
  shopPhone: string;
}

const STATUS_TONE: Record<string, string> = {
  requested: 'bg-violet-100 text-violet-700',
  pending: 'bg-amber-100 text-amber-700',
  shipped: 'bg-blue-100 text-blue-700',
  delivered: 'bg-green-100 text-green-700',
  returned: 'bg-red-100 text-red-600',
  cancelled: 'bg-slate-100 text-slate-500',
};

export function MyOrders({ slug, lang, accent, accentText, shopPhone }: Props) {
  const S = storefrontStrings(lang);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    if (!getCustomerToken(slug)) {
      setNeedsLogin(true);
      return;
    }
    Promise.all([
      customerApi<CustomerProfile>(slug, '/me'),
      customerApi<CustomerOrder[]>(slug, '/orders'),
    ])
      .then(([me, list]) => {
        setProfile(me);
        setOrders(list);
      })
      .catch(() => setNeedsLogin(true));

    // Saved products are a bonus panel — a failure here must not blank orders.
    customerApi<WishlistEntry[]>(slug, '/wishlist')
      .then(setWishlist)
      .catch(() => setWishlist([]));
  }, [slug]);

  if (needsLogin) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="text-sm text-slate-600">{S.accountNote}</p>
        <Link
          href={`/s/${slug}/account`}
          className="mt-4 inline-block rounded-xl px-5 py-2.5 text-sm font-bold"
          style={{ background: accent, color: accentText }}
        >
          {S.logIn}
        </Link>
      </section>
    );
  }

  if (!orders || !profile) {
    return <p className="py-10 text-center text-sm text-slate-500">…</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <span className="flex flex-col">
          <span className="font-baloo text-[15px] font-bold">{profile.name}</span>
          <span className="font-grotesk text-[11px] text-slate-500">{profile.phone}</span>
        </span>
        <button
          onClick={() => {
            clearCustomerToken(slug);
            setNeedsLogin(true);
          }}
          className="ml-auto text-[12px] font-semibold text-slate-500 hover:text-slate-700"
        >
          {S.logOut}
        </button>
      </div>

      {orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {S.noOrdersYet}
        </p>
      ) : (
        orders.map((order) => (
          <article
            key={order.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-500">
                #{order.reference}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  STATUS_TONE[order.status] ?? 'bg-slate-100 text-slate-500'
                }`}
              >
                {S.orderStatus(order.status)}
              </span>
              <span className="ml-auto text-[11px] text-slate-400">
                {new Date(order.createdAt).toLocaleDateString(
                  lang === 'bn' ? 'bn-BD' : 'en-GB',
                  { day: 'numeric', month: 'short', year: 'numeric' },
                )}
              </span>
            </div>

            <p className="mt-2 text-[13px] leading-5 text-slate-700">
              {order.items.map((i) => `${i.name} ×${i.qty}`).join(' · ')}
            </p>

            <p className="mt-1.5 text-[13px]">
              <span className="text-slate-500">{S.codTotal}: </span>
              <strong className="font-baloo">{takaIn(lang, order.codDuePoisha)}</strong>
            </p>

            {order.tracking && (
              <a
                href={order.tracking.url}
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700"
              >
                <TruckIcon size={13} stroke="#1d4ed8" />
                {S.trackParcel} · {order.tracking.code}
                <ExternalLinkIcon size={11} stroke="#1d4ed8" />
              </a>
            )}
          </article>
        ))
      )}

      {/* Saved products, with any drop since they were saved */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="font-baloo text-[15px] font-bold">{S.wishlistTitle}</p>
        {wishlist.length === 0 ? (
          <p className="mt-2 text-[13px] text-slate-500">{S.wishlistEmpty}</p>
        ) : (
          <ul className="mt-2.5 flex flex-col divide-y divide-slate-100">
            {wishlist.map((item) => (
              <li key={item.productId} className="flex items-center gap-3 py-2.5">
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image}
                    alt={item.name}
                    className="h-11 w-11 flex-none rounded-lg object-cover"
                  />
                ) : (
                  <span className="h-11 w-11 flex-none rounded-lg bg-slate-100" />
                )}
                <Link
                  href={`/s/${slug}/p/${item.productId}`}
                  className="min-w-0 flex-1"
                >
                  <span className="block truncate text-[13px] font-semibold">
                    {item.name}
                  </span>
                  <span className="flex items-center gap-2 text-[12px]">
                    <span className="font-baloo font-bold">
                      {takaIn(lang, item.pricePoisha)}
                    </span>
                    {item.droppedByPoisha > 0 && (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700">
                        {S.priceDropped} −{takaIn(lang, item.droppedByPoisha)}
                      </span>
                    )}
                    {!item.inStock && (
                      <span className="text-[10px] font-semibold text-red-600">
                        {S.stockOutBadge}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <a
        href={`tel:${shopPhone}`}
        className="rounded-xl px-4 py-2.5 text-center text-sm font-bold"
        style={{ background: accent, color: accentText }}
      >
        {S.callShop} · {shopPhone}
      </a>
    </div>
  );
}
