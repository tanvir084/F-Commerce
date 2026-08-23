import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ALL_FEATURES_ON, getShopPage } from '@/lib/public-api';
import { normalizeTheme, resolveTheme } from '@/lib/theme';
import { nIn, storefrontStrings, takaIn } from '@/lib/storefront-i18n';
import { OrderForm } from '@/components/OrderForm';
import { NotifyMe } from '@/components/NotifyMe';
import { Reviews } from '@/components/Reviews';
import { WishlistButton } from '@/components/WishlistButton';
import { JsonLd, productJsonLd } from '@/components/JsonLd';
import { FacebookPixel } from '@/components/FacebookPixel';
import { ShareButtons } from '@/components/ShareButtons';
import { ChatButtons } from '@/components/ChatButtons';
import { AddToCart } from '@/components/AddToCart';
import { ShieldIcon } from '@/components/icons';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000';

interface Props {
  params: Promise<{ shopSlug: string; productId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shopSlug, productId } = await params;
  const { shop, products } = await getShopPage(shopSlug);
  const product = products.find((p) => p.id === productId);
  if (!product) return { title: shop.name.bn };

  const features = shop.features ?? ALL_FEATURES_ON;
  const price = product.salePricePoisha ?? product.pricePoisha;
  const taka = `৳${Math.round(price / 100).toLocaleString('en-US')}`;
  const title = `${product.name} — ${taka} | ${shop.name.bn}`;
  // The share card only mentions concepts this shop actually deals in.
  const description = `${product.name} · ${taka}${
    features.condition && product.condition === 'pre-owned' ? ' · pre-owned, verified' : ''
  }${
    features.warranty && product.warrantyMonths > 0
      ? ` · warranty ${product.warrantyMonths} ${product.warrantyUnit ?? 'months'}`
      : ''
  }. ${shop.name.en} — ${shop.contactPhone}.`;

  // The card that renders when this link is pasted into a Facebook group or
  // Messenger chat, which is how most buyers will meet the product.
  return {
    title,
    description,
    alternates: { canonical: `${WEB_URL}/s/${shopSlug}/p/${productId}` },
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${WEB_URL}/s/${shopSlug}/p/${productId}`,
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/** The promised date, in the buyer's own script. */
function formatExpected(iso: string, lang: 'bn' | 'en'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    dateStyle: 'long',
  }).format(d);
}

export default async function ProductPage({ params }: Props) {
  const { shopSlug, productId } = await params;
  // Fresh read: the buyer is about to order at this price.
  const { shop, products } = await getShopPage(shopSlug, { noStore: true });
  const product = products.find((p) => p.id === productId);
  if (!product) notFound();

  const theme = normalizeTheme(shop.theme);
  const { palette, accent, accentText } = resolveTheme(theme);
  const lang = theme.lang;
  const S = storefrontStrings(lang);

  const features = shop.features ?? ALL_FEATURES_ON;
  // A shop that only sells new goods has nothing to distinguish with a badge.
  const badge = !features.condition
    ? null
    : product.condition === 'new'
      ? { text: S.newBadge, bg: '#16a34a' }
      : { text: S.usedBadge, bg: '#b45309' };

  const canonical = `${WEB_URL}/s/${shop.slug}/p/${product.id}`;

  return (
    <main
      className="mx-auto max-w-3xl sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-xl"
      style={{ background: palette.pageBg }}
    >
      <header
        className="flex items-center gap-3 px-5 py-4"
        style={{
          background: palette.header,
          color: palette.headerText,
          borderBottom: theme.preset === 'minimal' ? '1px solid #e2e8f0' : 'none',
        }}
      >
        <Link href={`/s/${shop.slug}`} className="text-sm font-semibold opacity-90">
          {S.backToShop}
        </Link>
        <span
          className="font-grotesk ml-auto text-xs uppercase tracking-[0.12em]"
          style={{ color: palette.headerSubText }}
        >
          {shop.name.en}
        </span>
      </header>

      <JsonLd data={productJsonLd(product, shop, canonical)} />
      <FacebookPixel
        pixelId={shop.facebookPixelId}
        event="ViewContent"
        params={{
          content_ids: [product.id],
          content_name: product.name,
          content_type: 'product',
          value: (product.salePricePoisha ?? product.pricePoisha) / 100,
          currency: 'BDT',
        }}
      />

      <div className="flex flex-col gap-5 px-4 py-5">
        {/* Product card */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="relative flex aspect-[16/10] w-full items-center justify-center bg-gradient-to-br from-blue-50 to-blue-100">
            {product.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.images[0]}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
            )}
            {badge && (
              <span
                className="absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide text-white"
                style={{ background: badge.bg }}
              >
                {badge.text}
              </span>
            )}
            {product.salePricePoisha !== null && (
              <span className="absolute right-3 top-3 rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white">
                -{nIn(lang, product.discountPercent ?? 0)}%
              </span>
            )}
          </div>
          <div className="flex flex-col gap-2 p-5">
            <h1 className="font-grotesk text-xl font-bold leading-7">{product.name}</h1>
            {product.salePricePoisha !== null ? (
              <p className="flex items-baseline gap-2">
                <span className="text-sm text-slate-400 line-through">
                  {takaIn(lang, product.pricePoisha)}
                </span>
                <span className="font-baloo text-[26px] font-bold text-red-700">
                  {takaIn(lang, product.salePricePoisha)}
                </span>
              </p>
            ) : (
              <p className="font-baloo text-[26px] font-bold" style={{ color: palette.priceColor }}>
                {(product.variants?.length ?? 0) > 0
                  ? S.fromPrice(takaIn(lang, product.pricePoisha))
                  : takaIn(lang, product.pricePoisha)}
              </p>
            )}
            {features.warranty && (
              <p className="flex items-center gap-1.5 text-[13px] text-slate-600">
                <ShieldIcon size={13} stroke="#16a34a" strokeWidth={2.4} />
                {product.warrantyMonths > 0
                  ? S.warrantyFor(
                      nIn(lang, product.warrantyMonths),
                      product.warrantyUnit ?? 'months',
                    )
                  : S.noWarranty}
                {product.warrantyNotes ? ` · ${product.warrantyNotes}` : ''}
              </p>
            )}
            {product.specs.length > 0 && (
              <div className="mt-2 border-t border-slate-100 pt-3">
                <p className="font-grotesk text-[11px] uppercase tracking-[0.12em] text-slate-400">
                  {S.specsTitle}
                </p>
                <dl className="mt-2 flex flex-col gap-1.5">
                  {product.specs.map((spec) => (
                    <div key={spec.label} className="flex gap-3 text-[13px] leading-5">
                      <dt className="w-28 flex-none text-slate-500">{spec.label}</dt>
                      <dd className="font-medium text-slate-800">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </section>

        {/* Order form */}
        {/* A pre-orderable product still checks out; the notice above the
            form is what changes. */}
        {product.inStock || product.preOrder ? (
          <>
            {product.preOrder && (
              <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
                <p className="text-[14px] font-bold text-amber-900">{S.preOrderTitle}</p>
                <p className="mt-1 text-[13px] leading-5 text-amber-900/80">
                  {product.preOrder.expectedAt
                    ? S.preOrderBy(formatExpected(product.preOrder.expectedAt, lang))
                    : S.preOrderNoDate}
                </p>
                {product.preOrder.advancePoisha > 0 && (
                  <p className="mt-1.5 text-[13px] font-semibold text-amber-900">
                    {S.preOrderAdvance(takaIn(lang, product.preOrder.advancePoisha))}
                  </p>
                )}
              </section>
            )}
            <OrderForm
            shopSlug={shop.slug}
            productId={product.id}
            unitPricePoisha={product.salePricePoisha ?? product.pricePoisha}
            options={product.options}
            variants={product.variants}
            pickupDiscountPoisha={product.pickupDiscountPoisha}
            courierFees={shop.courierFees}
            pickupPoint={shop.pickupPoint}
            shopPhone={shop.contactPhone}
            lang={lang}
            accent={accent}
            accentText={accentText}
            advancePayment={shop.advancePayment ?? null}
          />
          </>
        ) : (
          <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-center text-sm font-semibold text-red-700">
              {S.stockOutNotice}
            </p>
            <NotifyMe
              shopSlug={shop.slug}
              productId={product.id}
              lang={lang}
              accent={accent}
              accentText={accentText}
            />
            <a
              href={`tel:${shop.contactPhone}`}
              className="rounded-xl px-5 py-2.5 text-center text-sm font-bold"
              style={{ background: accent, color: accentText }}
            >
              {S.callShop} · {shop.contactPhone}
            </a>
          </section>
        )}

        {product.inStock && (
          <AddToCart
            shopSlug={shop.slug}
            productId={product.id}
            name={product.name}
            pricePoisha={product.salePricePoisha ?? product.pricePoisha}
            image={product.images[0]}
            lang={lang}
          />
        )}

        <ChatButtons
          whatsapp={shop.whatsapp}
          messenger={shop.messenger}
          productName={product.name}
          price={takaIn(lang, product.salePricePoisha ?? product.pricePoisha)}
          url={canonical}
          label={S.callShop}
        />

        <WishlistButton shopSlug={shop.slug} productId={product.id} lang={lang} />

        <Reviews
          shopSlug={shop.slug}
          productId={product.id}
          lang={lang}
          accent={accent}
          accentText={accentText}
        />

        <ShareButtons
          lang={lang}
          text={`${product.name} — ${takaIn(lang, product.salePricePoisha ?? product.pricePoisha)}`}
          path={`/s/${shop.slug}/p/${product.id}`}
        />

        <footer className="font-grotesk border-t border-slate-200 pt-4 text-center text-[11px] uppercase tracking-[0.08em] text-slate-400">
          Powered by F-commerce OS
        </footer>
      </div>
    </main>
  );
}
