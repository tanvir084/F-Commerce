import type { Metadata } from 'next';
import Link from 'next/link';
import { getShopPage } from '@/lib/public-api';
import { formatTaka, toBengaliDigits } from '@/lib/format';
import {
  GiftIcon,
  ListIcon,
  MapPinIcon,
  PhoneIcon,
  QrIcon,
  ShieldCheckIcon,
  ShieldIcon,
  TruckIcon,
} from '@/components/icons';

interface Props {
  params: Promise<{ shopSlug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shopSlug } = await params;
  const { shop } = await getShopPage(shopSlug);
  return {
    title: `${shop.name.bn} (${shop.name.en})`,
    description: `${shop.name.bn} — live catalogue, prices in ৳, warranty info. Call ${shop.contactPhone}.`,
    openGraph: {
      title: `${shop.name.bn} (${shop.name.en})`,
      description: 'Live product catalogue with prices and warranty.',
      type: 'website',
    },
  };
}

/** First grapheme of the Bengali name for the monogram badge. */
function monogram(name: string): string {
  const segmenter = new Intl.Segmenter('bn', { granularity: 'grapheme' });
  const first = segmenter.segment(name.trim())[Symbol.iterator]().next();
  return first.done ? '?' : first.value.segment;
}

export default async function ShopPage({ params }: Props) {
  const { shopSlug } = await params;
  const { shop, products } = await getShopPage(shopSlug);
  const hasUsed = products.some((p) => p.condition === 'pre-owned');

  return (
    <main className="mx-auto max-w-3xl">
      {/* Identity band */}
      <header className="bg-slate-900 px-6 pb-7 pt-10 text-white">
        <div className="flex items-center gap-4">
          <div className="font-baloo flex h-14 w-14 flex-none items-center justify-center rounded-2xl bg-amber-500 text-[26px] font-bold text-slate-900">
            {monogram(shop.name.bn)}
          </div>
          <div className="flex flex-col gap-0.5">
            <h1 className="font-baloo text-[28px] font-bold leading-9">{shop.name.bn}</h1>
            <p className="font-grotesk text-xs uppercase tracking-[0.14em] text-slate-400">
              {shop.name.en}
              {shop.pickupPoint ? ` · ${shop.pickupPoint.split(',').pop()?.trim()}` : ''}
            </p>
          </div>
        </div>

        <div className="mt-6 flex gap-2.5">
          <a
            href={`tel:${shop.contactPhone}`}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2.5 text-sm font-bold text-slate-900"
          >
            <PhoneIcon size={15} strokeWidth={2.2} />
            {shop.contactPhone}
          </a>
          <Link
            href={`/s/${shop.slug}/prices`}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-600 px-3 py-2.5 text-sm font-semibold text-slate-200"
          >
            <ListIcon size={15} />
            Price list
          </Link>
        </div>

        {/* Trust strip */}
        <div className="mt-5 flex flex-wrap gap-2">
          {hasUsed && (
            <span className="flex items-center gap-2 rounded-full border border-slate-700 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200">
              <ShieldCheckIcon size={17} stroke="#4ade80" strokeWidth={2.2} />
              Verified used units
            </span>
          )}
          <span className="flex items-center gap-2 rounded-full border border-slate-700 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200">
            <TruckIcon size={17} stroke="#fbbf24" strokeWidth={2} />
            সারাদেশে delivery
          </span>
          {hasUsed && (
            <span className="flex items-center gap-2 rounded-full border border-slate-700 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200">
              <QrIcon size={17} stroke="#93c5fd" strokeWidth={2} />
              QR warranty
            </span>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-5 px-4 py-5">
        {/* Delivery card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="font-baloo text-base font-bold">ডেলিভারি তথ্য</p>
          <div className="mt-3 flex flex-col gap-2.5 text-[13px] leading-5 text-slate-700">
            <p className="flex items-center gap-2.5">
              <TruckIcon size={15} stroke="#2563eb" />
              <span>
                ঢাকার ভিতরে <strong className="font-semibold">{formatTaka(shop.courierFees.insideDhakaPoisha)}</strong> · ঢাকার
                বাইরে <strong className="font-semibold">{formatTaka(shop.courierFees.outsideDhakaPoisha)}</strong>
              </span>
            </p>
            {shop.pickupPoint && (
              <p className="flex items-center gap-2.5">
                <MapPinIcon size={15} stroke="#2563eb" />
                <span>Pickup point: {shop.pickupPoint}</span>
              </p>
            )}
            {shop.pickupDiscountRules && (
              <p className="flex items-center gap-2.5">
                <GiftIcon size={15} stroke="#2563eb" />
                <span>{shop.pickupDiscountRules}</span>
              </p>
            )}
          </div>
        </section>

        {/* Products */}
        <div className="flex items-baseline justify-between">
          <h2 className="font-baloo text-lg font-bold">সব Product</h2>
          <span className="text-xs text-slate-500">{toBengaliDigits(products.length)}টি item</span>
        </div>

        {products.length === 0 ? (
          <p className="py-12 text-center text-slate-500">কোনো product এখনো যোগ করা হয়নি।</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {products.map((product) => (
              <article
                key={product.id}
                className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${
                  product.inStock ? '' : 'opacity-75'
                }`}
              >
                <div className="relative flex aspect-square w-full items-center justify-center bg-gradient-to-br from-blue-50 to-blue-100">
                  {product.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.images[0]}
                      alt={product.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <PackagePlaceholder />
                  )}
                  <span
                    className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide text-white ${
                      !product.inStock
                        ? 'bg-red-600'
                        : product.condition === 'new'
                          ? 'bg-green-600'
                          : 'bg-amber-700'
                    }`}
                  >
                    {!product.inStock ? 'STOCK OUT' : product.condition === 'new' ? 'নতুন' : 'USED'}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-0.5 p-3">
                  <h3 className="font-grotesk text-[13px] font-semibold leading-[17px]">
                    {product.name}
                  </h3>
                  <p
                    className={`font-baloo text-[19px] font-bold ${
                      product.inStock ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {formatTaka(product.pricePoisha)}
                  </p>
                  <p className="mt-auto flex items-center gap-1 pt-1 text-[11px] text-slate-500">
                    <ShieldIcon
                      size={11}
                      stroke={product.inStock ? '#16a34a' : '#94a3b8'}
                      strokeWidth={2.4}
                    />
                    {!product.inStock
                      ? 'আবার আসছে'
                      : product.warrantyMonths > 0
                        ? `Warranty ${toBengaliDigits(product.warrantyMonths)} মাস`
                        : 'Warranty নেই'}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}

        <footer className="font-grotesk border-t border-slate-200 pt-4 text-center text-[11px] uppercase tracking-[0.08em] text-slate-400">
          Powered by F-commerce OS
        </footer>
      </div>
    </main>
  );
}

function PackagePlaceholder() {
  return (
    <svg
      width="52"
      height="52"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#60a5fa"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  );
}
