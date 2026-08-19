import type { Metadata } from 'next';
import Link from 'next/link';
import { getShopPage, PublicShopPage } from '@/lib/public-api';
import { formatTaka, toBengaliDigits } from '@/lib/format';
import { normalizeTheme, resolveTheme, ShopTheme } from '@/lib/theme';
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
  searchParams: Promise<{ category?: string }>;
}

type PublicProduct = PublicShopPage['products'][number];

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

export default async function ShopPage({ params, searchParams }: Props) {
  const { shopSlug } = await params;
  const { category } = await searchParams;
  const { shop, products } = await getShopPage(shopSlug);

  const theme = normalizeTheme(shop.theme);
  const { palette, accent, accentText } = resolveTheme(theme);
  const hasUsed = products.some((p) => p.condition === 'pre-owned');
  const categories = [...new Set(products.map((p) => p.category))];
  const visible = category
    ? products.filter((p) => p.category === category)
    : products;

  const sections = theme.sections.filter((s) => s.visible);

  return (
    <main className="mx-auto max-w-3xl" style={{ background: palette.pageBg }}>
      {/* Identity band — always first */}
      <header
        className="px-6 pb-7 pt-10"
        style={{
          background: palette.header,
          color: palette.headerText,
          borderBottom: theme.preset === 'minimal' ? '1px solid #e2e8f0' : 'none',
        }}
      >
        <div className="flex items-center gap-4">
          <div
            className="font-baloo flex h-14 w-14 flex-none items-center justify-center rounded-2xl text-[26px] font-bold"
            style={{ background: accent, color: accentText }}
          >
            {monogram(shop.name.bn)}
          </div>
          <div className="flex flex-col gap-0.5">
            <h1 className="font-baloo text-[28px] font-bold leading-9">{shop.name.bn}</h1>
            <p
              className="font-grotesk text-xs uppercase tracking-[0.14em]"
              style={{ color: palette.headerSubText }}
            >
              {shop.name.en}
              {shop.pickupPoint ? ` · ${shop.pickupPoint.split(',').pop()?.trim()}` : ''}
            </p>
          </div>
        </div>

        <div className="mt-6 flex gap-2.5">
          <a
            href={`tel:${shop.contactPhone}`}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold"
            style={{ background: accent, color: accentText }}
          >
            <PhoneIcon size={15} strokeWidth={2.2} stroke={accentText} />
            {shop.contactPhone}
          </a>
          <Link
            href={`/s/${shop.slug}/prices`}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold"
            style={{
              border: `1px solid ${palette.outlineBtnBorder}`,
              color: palette.outlineBtnText,
            }}
          >
            <ListIcon size={15} stroke={palette.outlineBtnText} />
            Price list
          </Link>
        </div>
      </header>

      <div className="flex flex-col gap-5 px-4 py-5">
        {sections.map(({ key }) => {
          switch (key) {
            case 'trust':
              return (
                <TrustStrip
                  key={key}
                  hasUsed={hasUsed}
                  chip={{
                    border: theme.preset === 'minimal' ? '#e2e8f0' : '#e2e8f0',
                    bg: '#ffffff',
                    text: '#334155',
                  }}
                />
              );
            case 'delivery':
              return <DeliveryCard key={key} shop={shop} />;
            case 'categories':
              return (
                <nav key={key} className="flex flex-wrap gap-2">
                  <CategoryTab
                    href={`/s/${shop.slug}`}
                    label="সব"
                    active={!category}
                    activeBg={palette.header === '#ffffff' ? '#0f172a' : palette.header}
                  />
                  {categories.map((c) => (
                    <CategoryTab
                      key={c}
                      href={`/s/${shop.slug}?category=${encodeURIComponent(c)}`}
                      label={c}
                      active={category === c}
                      activeBg={palette.header === '#ffffff' ? '#0f172a' : palette.header}
                    />
                  ))}
                </nav>
              );
            case 'products':
              return (
                <section key={key} className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-baloo text-lg font-bold">
                      {category ? category : 'সব Product'}
                    </h2>
                    <span className="text-xs text-slate-500">
                      {toBengaliDigits(visible.length)}টি item
                    </span>
                  </div>
                  {visible.length === 0 ? (
                    <p className="py-12 text-center text-slate-500">
                      কোনো product এখনো যোগ করা হয়নি।
                    </p>
                  ) : (
                    <ProductList
                      products={visible}
                      theme={theme}
                      priceColor={palette.priceColor}
                    />
                  )}
                </section>
              );
          }
        })}

        <footer className="font-grotesk border-t border-slate-200 pt-4 text-center text-[11px] uppercase tracking-[0.08em] text-slate-400">
          Powered by F-commerce OS
        </footer>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------

function TrustStrip({
  hasUsed,
  chip,
}: {
  hasUsed: boolean;
  chip: { border: string; bg: string; text: string };
}) {
  const style = {
    border: `1px solid ${chip.border}`,
    background: chip.bg,
    color: chip.text,
  };
  return (
    <div className="flex flex-wrap gap-2">
      {hasUsed && (
        <span className="flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium" style={style}>
          <ShieldCheckIcon size={17} stroke="#16a34a" strokeWidth={2.2} />
          Verified used units
        </span>
      )}
      <span className="flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium" style={style}>
        <TruckIcon size={17} stroke="#d97706" strokeWidth={2} />
        সারাদেশে delivery
      </span>
      {hasUsed && (
        <span className="flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium" style={style}>
          <QrIcon size={17} stroke="#2563eb" strokeWidth={2} />
          QR warranty
        </span>
      )}
    </div>
  );
}

function DeliveryCard({ shop }: { shop: PublicShopPage['shop'] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="font-baloo text-base font-bold">ডেলিভারি তথ্য</p>
      <div className="mt-3 flex flex-col gap-2.5 text-[13px] leading-5 text-slate-700">
        <p className="flex items-center gap-2.5">
          <TruckIcon size={15} stroke="#2563eb" />
          <span>
            ঢাকার ভিতরে{' '}
            <strong className="font-semibold">{formatTaka(shop.courierFees.insideDhakaPoisha)}</strong> · ঢাকার বাইরে{' '}
            <strong className="font-semibold">{formatTaka(shop.courierFees.outsideDhakaPoisha)}</strong>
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
  );
}

function CategoryTab({
  href,
  label,
  active,
  activeBg,
}: {
  href: string;
  label: string;
  active: boolean;
  activeBg: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-full px-3.5 py-1.5 text-xs font-semibold"
      style={
        active
          ? { background: activeBg, color: '#ffffff' }
          : { background: '#ffffff', border: '1px solid #e2e8f0', color: '#334155' }
      }
    >
      {label}
    </Link>
  );
}

function ProductList({
  products,
  theme,
  priceColor,
}: {
  products: PublicProduct[];
  theme: ShopTheme;
  priceColor: string;
}) {
  if (theme.cardStyle === 'list') {
    return (
      <div className="flex flex-col gap-2.5">
        {products.map((p) => (
          <ListCard key={p.id} product={p} theme={theme} priceColor={priceColor} />
        ))}
      </div>
    );
  }
  const grid =
    theme.cardStyle === 'large' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3';
  return (
    <div className={`grid gap-3 ${grid}`}>
      {products.map((p) => (
        <GridCard key={p.id} product={p} theme={theme} priceColor={priceColor} />
      ))}
    </div>
  );
}

function badgeFor(product: PublicProduct, theme: ShopTheme) {
  if (theme.cardOptions.stockStatus && !product.inStock) {
    return { text: 'STOCK OUT', bg: '#dc2626' };
  }
  if (!theme.cardOptions.conditionBadge) return null;
  return product.condition === 'new'
    ? { text: 'নতুন', bg: '#16a34a' }
    : { text: 'USED', bg: '#b45309' };
}

function warrantyLine(product: PublicProduct, theme: ShopTheme) {
  if (theme.cardOptions.stockStatus && !product.inStock) return 'আবার আসছে';
  if (!theme.cardOptions.warranty) return null;
  return product.warrantyMonths > 0
    ? `Warranty ${toBengaliDigits(product.warrantyMonths)} মাস`
    : 'Warranty নেই';
}

function specsPreview(product: PublicProduct) {
  return product.specs
    .slice(0, 2)
    .map((s) => s.value)
    .join(' · ');
}

function GridCard({
  product,
  theme,
  priceColor,
}: {
  product: PublicProduct;
  theme: ShopTheme;
  priceColor: string;
}) {
  const dim = theme.cardOptions.stockStatus && !product.inStock;
  const badge = badgeFor(product, theme);
  const warranty = warrantyLine(product, theme);
  return (
    <article
      className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${dim ? 'opacity-75' : ''}`}
    >
      <div className="relative flex aspect-square w-full items-center justify-center bg-gradient-to-br from-blue-50 to-blue-100">
        {product.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.images[0]} alt={product.name} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <PackagePlaceholder />
        )}
        {badge && (
          <span
            className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide text-white"
            style={{ background: badge.bg }}
          >
            {badge.text}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-3">
        <h3 className="font-grotesk text-[13px] font-semibold leading-[17px]">{product.name}</h3>
        {theme.cardOptions.specsPreview && product.specs.length > 0 && (
          <p className="text-[11px] text-slate-500">{specsPreview(product)}</p>
        )}
        <p className="font-baloo text-[19px] font-bold" style={{ color: dim ? '#64748b' : priceColor }}>
          {formatTaka(product.pricePoisha)}
        </p>
        {warranty && (
          <p className="mt-auto flex items-center gap-1 pt-1 text-[11px] text-slate-500">
            <ShieldIcon size={11} stroke={dim ? '#94a3b8' : '#16a34a'} strokeWidth={2.4} />
            {warranty}
          </p>
        )}
      </div>
    </article>
  );
}

function ListCard({
  product,
  theme,
  priceColor,
}: {
  product: PublicProduct;
  theme: ShopTheme;
  priceColor: string;
}) {
  const dim = theme.cardOptions.stockStatus && !product.inStock;
  const badge = badgeFor(product, theme);
  const warranty = warrantyLine(product, theme);
  const sub = [
    theme.cardOptions.specsPreview && product.specs.length > 0 ? specsPreview(product) : null,
    warranty,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <article
      className={`flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm ${dim ? 'opacity-75' : ''}`}
    >
      <div className="flex h-[74px] w-[74px] flex-none items-center justify-center overflow-hidden rounded-[10px] bg-gradient-to-br from-blue-50 to-blue-100">
        {product.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.images[0]} alt={product.name} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <PackagePlaceholder size={30} />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="font-grotesk text-sm font-semibold leading-[18px]">{product.name}</h3>
        {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
        <div className="mt-auto flex items-center justify-between">
          <span className="font-baloo text-lg font-bold" style={{ color: dim ? '#64748b' : priceColor }}>
            {formatTaka(product.pricePoisha)}
          </span>
          {badge && (
            <span
              className="rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white"
              style={{ background: badge.bg }}
            >
              {badge.text}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

function PackagePlaceholder({ size = 52 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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
