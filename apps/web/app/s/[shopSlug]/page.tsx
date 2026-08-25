import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ALL_FEATURES_ON,
  getShopPage,
  PublicShopPage,
  ShopFeatures,
  TrustBadge,
} from '@/lib/public-api';
import { normalizeTheme, resolveTheme, ShopTheme } from '@/lib/theme';
import {
  nIn,
  storefrontStrings,
  StorefrontStrings,
  takaIn,
} from '@/lib/storefront-i18n';
import { SortSelect } from '@/components/SortSelect';
import { Countdown } from '@/components/Countdown';
import { ShareButtons } from '@/components/ShareButtons';
import { ChatButtons } from '@/components/ChatButtons';
import { CartLink } from '@/components/CartLink';
import { StorefrontSearch } from '@/components/StorefrontSearch';
import { searchProducts } from '@/lib/product-search';
import { JsonLd, shopJsonLd } from '@/components/JsonLd';
import { FacebookPixel } from '@/components/FacebookPixel';
import { PushOptIn } from '@/components/PushOptIn';
import {
  AlertIcon,
  CheckIcon,
  GiftIcon,
  UserIcon,
  ListIcon,
  MapPinIcon,
  PhoneIcon,
  QrIcon,
  ShieldCheckIcon,
  ShieldIcon,
  TruckIcon,
} from '@/components/icons';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000';

/** Notice colours by tone — readable on both light and dark presets. */
const NOTICE_TONES: Record<'info' | 'success' | 'warning', React.CSSProperties> = {
  info: { background: '#eff6ff', borderColor: '#bfdbfe', color: '#1d4ed8' },
  success: { background: '#f0fdf4', borderColor: '#bbf7d0', color: '#15803d' },
  warning: { background: '#fffbeb', borderColor: '#fde68a', color: '#b45309' },
};

interface Props {
  params: Promise<{ shopSlug: string }>;
  searchParams: Promise<{
    category?: string;
    q?: string;
    preview?: string;
    theme?: string;
    sort?: string;
  }>;
}

type PublicProduct = PublicShopPage['products'][number];
type Lang = ShopTheme['lang'];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shopSlug } = await params;
  const { shop } = await getShopPage(shopSlug);
  return {
    title: `${shop.name.bn} (${shop.name.en})`,
    description: `${shop.name.bn} — live catalogue, prices in ৳, warranty info. Call ${shop.contactPhone}.`,
    alternates: { canonical: `${WEB_URL}/s/${shopSlug}` },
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
  const { category, q, preview, theme: draftTheme, sort } = await searchParams;
  // Design-editor preview: skip the cache and render the (unsaved) draft
  // theme passed in the URL instead of the stored one.
  const { shop, products } = await getShopPage(shopSlug, {
    noStore: preview !== undefined,
  });

  let themeSource = shop.theme;
  if (preview !== undefined && draftTheme) {
    try {
      themeSource = JSON.parse(draftTheme);
    } catch {
      /* malformed draft → fall back to the saved theme */
    }
  }
  const theme = normalizeTheme(themeSource);
  const { palette, accent, accentText } = resolveTheme(theme);
  const lang = theme.lang;
  const S = storefrontStrings(lang);

  // Concepts this shop actually uses; older API responses default to on.
  const features = shop.features ?? ALL_FEATURES_ON;
  const trustBadges = shop.trustBadges ?? [];
  const categories = [...new Set(products.map((p) => p.category))];
  // A search spans the whole catalogue; a category tab narrows it. They are
  // never both applied, so the result always matches what the UI claims.
  const query = q?.trim() ?? '';
  const matched = query
    ? searchProducts(products, query)
    : category
      ? products.filter((p) => p.category === category)
      : products;
  const visible = [...matched].sort((a, b) => {
    const priceOf = (p: PublicProduct) => p.salePricePoisha ?? p.pricePoisha;
    if (sort === 'price-asc') return priceOf(a) - priceOf(b);
    if (sort === 'price-desc') return priceOf(b) - priceOf(a);
    return 0; // API order = newest first
  });

  /** Keep category + sort in sync across both controls. */
  const buildUrl = (cat: string | undefined, s: string | undefined) => {
    const params = new URLSearchParams();
    if (cat) params.set('category', cat);
    if (s) params.set('sort', s);
    // Deliberately drops `q`: picking a category means leaving the search.
    const qs = params.toString();
    return `/s/${shop.slug}${qs ? `?${qs}` : ''}`;
  };

  const sortOptions = [
    { key: 'newest', label: S.sortNewest, url: buildUrl(category, undefined) },
    { key: 'price-asc', label: S.sortPriceAsc, url: buildUrl(category, 'price-asc') },
    { key: 'price-desc', label: S.sortPriceDesc, url: buildUrl(category, 'price-desc') },
  ];

  const cover = shop.bannerImage ?? null;
  // What this shop sells, in the seller's words; the English name is only a
  // fallback for shops that have not written one.
  const subtitle =
    shop.tagline?.trim() ||
    `${shop.name.en}${
      shop.pickupPoint ? ` · ${shop.pickupPoint.split(',').pop()?.trim()}` : ''
    }`;
  const promo = shop.promo ?? (shop.activeBanner ? { text: shop.activeBanner, image: null } : null);
  const notice = shop.notice ?? null;
  // Only meaningful once the seller set hours; an unset shop is always open.
  const hours = shop.hours?.enabled ? shop.hours : null;

  const sections = theme.sections.filter((s) => s.visible);
  const [courierPre, courierMid, courierPost] = S.courierLine('', '');

  return (
    <main
      className="mx-auto max-w-3xl sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-xl"
      style={{ background: palette.pageBg }}
    >
      <JsonLd
        data={shopJsonLd(shop, `${WEB_URL}/s/${shop.slug}`, products.length)}
      />
      <FacebookPixel pixelId={shop.facebookPixelId} />

      {/* Identity band — always first. A cover image leads when the seller
          uploads one; the name sits on a scrim so it stays readable. */}
      <header
        className={cover ? 'relative' : 'px-6 pb-7 pt-10'}
        style={
          cover
            ? undefined
            : {
                background: palette.header,
                color: palette.headerText,
                borderBottom: theme.preset === 'minimal' ? '1px solid #e2e8f0' : 'none',
              }
        }
      >
        {cover ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={cover}
              alt={shop.name.bn}
              className="h-32 w-full object-cover sm:h-40 lg:h-44"
            />
            {/* Most sellers put their name in the artwork itself, so the
                overlay is opt-in from the design editor. */}
            {theme.showNameOnBanner && (
              <>
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(15,23,42,0.05) 40%, rgba(15,23,42,0.80) 100%)',
                  }}
                />
                <div className="absolute inset-x-0 bottom-0 px-5 pb-4 text-white">
                  <h1 className="font-baloo text-[26px] font-bold leading-8 drop-shadow-sm">
                    {shop.name.bn}
                  </h1>
                  <p className="font-grotesk text-xs uppercase tracking-[0.14em] text-white/80">
                    {subtitle}
                  </p>
                </div>
              </>
            )}
          </>
        ) : (
          <>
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
                  {subtitle}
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
                {S.priceList}
              </Link>
              <Link
                href={`/s/${shop.slug}/orders`}
                className="flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                style={{
                  border: `1px solid ${palette.outlineBtnBorder}`,
                  color: palette.outlineBtnText,
                }}
              >
                <UserIcon size={16} stroke={palette.outlineBtnText} />
                <span className="hidden sm:inline">{S.myOrders}</span>
              </Link>
            </div>
          </>
        )}
      </header>

      {/* With a cover, the contact row sits on the page below the artwork. */}
      {cover && (
        <div className="flex gap-2.5 px-4 pt-4">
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
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700"
          >
            <ListIcon size={15} stroke="#334155" />
            {S.priceList}
          </Link>
          <Link
            href={`/s/${shop.slug}/orders`}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700"
          >
            <UserIcon size={16} stroke="#334155" />
            <span className="hidden sm:inline">{S.myOrders}</span>
          </Link>
          {/* Only shows once something is in the bag. */}
          <CartLink
            shopSlug={shop.slug}
            lang={lang}
            accent={accent}
            accentText={accentText}
          />
        </div>
      )}

      {promo && (promo.image || promo.text) && (
        <div className="px-4 pt-4">
          {promo.image ? (
            /* Promo artwork is designed as a whole: never crop it, never
               cover it. The caption sits underneath if the seller wrote one. */
            <div className="overflow-hidden rounded-2xl shadow-sm">
              {/* The seller's artwork already carries the offer text, so it is
                  shown alone — repeating it underneath looked like a bug. The
                  text still serves as the alt description. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {/* A fixed wide ratio keeps the promo a ribbon rather than a
                  wall: it scales with the viewport and never pushes the
                  products below the fold. Sellers are told to upload 4:1
                  artwork so nothing important lands in the crop. */}
              <img
                src={promo.image}
                alt={promo.text ?? 'Offer'}
                className="block aspect-[4/1] w-full object-cover object-center"
              />
              {promo.endsAt && (
                <div
                  className="flex items-center justify-center px-4 py-2"
                  style={{ background: accent, color: accentText }}
                >
                  <Countdown
                    endsAt={promo.endsAt}
                    lang={lang}
                    label={S.endsIn}
                    color={accentText}
                  />
                </div>
              )}
            </div>
          ) : (
            <div
              className="overflow-hidden rounded-2xl shadow-sm"
              style={{ background: accent, color: accentText }}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5">
                <p className="flex items-center gap-2.5 text-[15px] font-bold leading-6">
                  <GiftIcon size={19} stroke={accentText} strokeWidth={2.2} className="flex-none" />
                  {promo.text}
                </p>
                {promo.endsAt && (
                  <span className="ml-auto">
                    <Countdown
                      endsAt={promo.endsAt}
                      lang={lang}
                      label={S.endsIn}
                      color={accentText}
                    />
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {hours && !hours.open && (
        <div className="px-4 pt-3">
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] font-medium leading-5 text-amber-900">
            <AlertIcon size={16} strokeWidth={2.2} stroke="#92400e" className="mt-px flex-none" />
            <span>
              এখন দোকান বন্ধ
              {hours.opensAt && ` — ${hours.opensAt}-টায় খুলবে`}
              {/* Whether an order placed now is any use is the seller's
                  call, so say which it is rather than guessing. */}
              {hours.acceptingOrders ? '। অর্ডার করে রাখতে পারেন।' : '।'}
            </span>
          </div>
        </div>
      )}

      {notice && (
        <div className="px-4 pt-3">
          <div
            className="flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-[13px] font-medium leading-5"
            style={NOTICE_TONES[notice.tone]}
          >
            <AlertIcon
              size={16}
              strokeWidth={2.2}
              stroke={NOTICE_TONES[notice.tone].color}
              className="mt-px flex-none"
            />
            {notice.text}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-5 px-4 py-5">
        {sections.map(({ key }) => {
          switch (key) {
            case 'trust':
              return <TrustStrip key={key} badges={trustBadges} />;
            case 'delivery':
              return (
                <DeliveryCard
                  key={key}
                  shop={shop}
                  lang={lang}
                  S={S}
                  courier={[courierPre, courierMid, courierPost]}
                />
              );
            case 'categories':
              return (
                <nav key={key} className="flex flex-wrap gap-2">
                  <CategoryTab
                    href={buildUrl(undefined, sort)}
                    label={lang === 'bn' ? 'সব' : 'All'}
                    active={!category}
                    activeBg={palette.header === '#ffffff' ? '#0f172a' : palette.header}
                  />
                  {categories.map((c) => (
                    <CategoryTab
                      key={c}
                      href={buildUrl(c, sort)}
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
                  {/* Search sits above the grid: past a few dozen products
                      the category tabs stop being enough to find anything. */}
                  <StorefrontSearch
                    shopSlug={shop.slug}
                    initialQuery={query}
                    category={category}
                    sort={sort}
                    lang={lang}
                    accent={accent}
                  />
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-baloo text-lg font-bold">
                      {query
                        ? S.searchResults(nIn(lang, visible.length), query)
                        : category
                          ? category
                          : S.allProducts}
                    </h2>
                    <span className="flex items-center gap-2.5">
                      {!query && (
                        <span className="text-xs text-slate-500">
                          {S.itemsCount(nIn(lang, visible.length))}
                        </span>
                      )}
                      <SortSelect value={sort ?? 'newest'} options={sortOptions} />
                    </span>
                  </div>
                  {visible.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="text-slate-500">
                        {query ? S.searchNothing(query) : S.noProducts}
                      </p>
                      {query && (
                        <Link
                          href={`/s/${shop.slug}`}
                          className="mt-3 inline-block text-sm font-semibold underline"
                          style={{ color: accent }}
                        >
                          {S.searchClearCta}
                        </Link>
                      )}
                    </div>
                  ) : (
                    <ProductList
                      products={visible}
                      theme={theme}
                      features={features}
                      priceColor={palette.priceColor}
                      S={S}
                      slug={shop.slug}
                    />
                  )}
                </section>
              );
          }
        })}

        <PushOptIn
          shopSlug={shop.slug}
          publicKey={shop.pushPublicKey}
          lang={lang}
          accent={accent}
          accentText={accentText}
        />

        <ShareButtons
          lang={lang}
          text={`${shop.name.bn} — ${S.allProducts}`}
          path={`/s/${shop.slug}`}
        />

        <footer className="font-grotesk border-t border-slate-200 pt-4 text-center text-[11px] uppercase tracking-[0.08em] text-slate-400">
          Powered by F-commerce OS
        </footer>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------

/** Icon set a seller can choose from for their own badges. */
const BADGE_ICONS = {
  shield: { Icon: ShieldCheckIcon, color: '#16a34a' },
  truck: { Icon: TruckIcon, color: '#d97706' },
  qr: { Icon: QrIcon, color: '#2563eb' },
  gift: { Icon: GiftIcon, color: '#db2777' },
  check: { Icon: CheckIcon, color: '#0f766e' },
} as const;

/**
 * The badges are the shop's own words, not ours: an electronics shop keeps
 * "Verified used units", a clothing shop writes whatever it actually offers.
 */
function TrustStrip({ badges }: { badges: TrustBadge[] }) {
  if (badges.length === 0) return null;
  const style = { border: '1px solid #e2e8f0', background: '#ffffff', color: '#334155' };

  return (
    <div className="flex flex-wrap gap-2">
      {badges.map((badge) => {
        const { Icon, color } = BADGE_ICONS[badge.icon] ?? BADGE_ICONS.check;
        return (
          <span
            key={`${badge.icon}-${badge.text}`}
            className="flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium"
            style={style}
          >
            <Icon size={17} stroke={color} strokeWidth={2.2} />
            {badge.text}
          </span>
        );
      })}
    </div>
  );
}

function DeliveryCard({
  shop,
  lang,
  S,
  courier,
}: {
  shop: PublicShopPage['shop'];
  lang: Lang;
  S: StorefrontStrings;
  courier: [string, string, string];
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="font-baloo text-base font-bold">{S.deliveryInfo}</p>
      <div className="mt-3 flex flex-col gap-2.5 text-[13px] leading-5 text-slate-700">
        <p className="flex items-center gap-2.5">
          <TruckIcon size={15} stroke="#2563eb" />
          <span>
            {courier[0]}
            <strong className="font-semibold">
              {takaIn(lang, shop.courierFees.insideDhakaPoisha)}
            </strong>
            {courier[1]}
            <strong className="font-semibold">
              {takaIn(lang, shop.courierFees.outsideDhakaPoisha)}
            </strong>
            {courier[2]}
          </span>
        </p>
        {shop.pickupPoint && (
          <p className="flex items-center gap-2.5">
            <MapPinIcon size={15} stroke="#2563eb" />
            <span>
              {S.pickupPoint}: {shop.pickupPoint}
            </span>
          </p>
        )}
        {/* The flat amount first — it is the concrete promise; the seller's
            own wording follows for anything more specific. */}
        {(shop.pickupDiscountPoisha ?? 0) > 0 && (
          <p className="flex items-center gap-2.5">
            <GiftIcon size={15} stroke="#2563eb" />
            <span className="font-semibold">
              {S.pickupSaveLine(takaIn(lang, shop.pickupDiscountPoisha))}
            </span>
          </p>
        )}
        {(shop.whatsapp || shop.messenger) && (
          <div className="pt-1">
            <ChatButtons
              whatsapp={shop.whatsapp}
              messenger={shop.messenger}
              url={`${WEB_URL}/s/${shop.slug}`}
              label={S.callShop}
            />
          </div>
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
  features,
  priceColor,
  S,
  slug,
}: {
  products: PublicProduct[];
  theme: ShopTheme;
  features: ShopFeatures;
  priceColor: string;
  S: StorefrontStrings;
  slug: string;
}) {
  if (theme.cardStyle === 'list') {
    return (
      <div className="flex flex-col gap-2.5">
        {products.map((p) => (
          <ListCard
            key={p.id}
            product={p}
            theme={theme}
            features={features}
            priceColor={priceColor}
            S={S}
            slug={slug}
          />
        ))}
      </div>
    );
  }
  const grid =
    theme.cardStyle === 'large' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3';
  return (
    <div className={`grid gap-3 ${grid}`}>
      {products.map((p) => (
        <GridCard
          key={p.id}
          product={p}
          theme={theme}
          features={features}
          priceColor={priceColor}
          S={S}
          slug={slug}
        />
      ))}
    </div>
  );
}

/** A variant product's price is a floor, not a fixed number. */
function priceText(
  product: PublicProduct,
  lang: Lang,
  S: StorefrontStrings,
  poisha: number,
): string {
  const amount = takaIn(lang, poisha);
  return (product.variants?.length ?? 0) > 0 ? S.fromPrice(amount) : amount;
}

function badgeFor(
  product: PublicProduct,
  theme: ShopTheme,
  S: StorefrontStrings,
  showCondition: boolean,
) {
  if (theme.cardOptions.stockStatus && !product.inStock) {
    // "Sold out today" is a promise the shop can keep; "stock out" is not.
    // Telling a buyer to come back tomorrow keeps the sale.
    if (product.soldOutToday) return { text: S.soldOutTodayBadge, bg: '#b45309' };
    // A pre-orderable product is still buyable — saying "sold out" would
    // turn away the sale the shop is willing to take.
    return product.preOrder
      ? { text: S.preOrderBadge, bg: '#b45309' }
      : { text: S.stockOutBadge, bg: '#dc2626' };
  }
  // A shop that does not sell used goods has no "new vs pre-owned" to show.
  if (!showCondition || !theme.cardOptions.conditionBadge) return null;
  return product.condition === 'new'
    ? { text: S.newBadge, bg: '#16a34a' }
    : { text: S.usedBadge, bg: '#b45309' };
}

function warrantyLine(
  product: PublicProduct,
  theme: ShopTheme,
  S: StorefrontStrings,
  showWarranty: boolean,
) {
  if (theme.cardOptions.stockStatus && !product.inStock) {
    if (product.soldOutToday) return S.backTomorrow;
    return product.preOrder ? null : S.restocking;
  }
  if (!showWarranty || !theme.cardOptions.warranty) return null;
  if (product.warrantyMonths <= 0) return S.noWarranty;
  return S.warrantyFor(
    nIn(theme.lang, product.warrantyMonths),
    product.warrantyUnit ?? 'months',
  );
}

function specsPreview(product: PublicProduct) {
  return product.specs
    .slice(0, 2)
    .map((s) => s.value)
    .join(' · ');
}

function Price({
  product,
  theme,
  S,
  priceColor,
  dim,
  size,
}: {
  product: PublicProduct;
  theme: ShopTheme;
  S: StorefrontStrings;
  priceColor: string;
  dim: boolean;
  size: 'grid' | 'list';
}) {
  const main = size === 'grid' ? 'text-[19px]' : 'text-lg';
  if (product.salePricePoisha !== null && !dim) {
    return (
      <span className="flex items-baseline gap-1.5">
        <span className="text-[12px] text-slate-400 line-through">
          {takaIn(theme.lang, product.pricePoisha)}
        </span>
        <span className={`font-baloo ${main} font-bold text-red-700`}>
          {takaIn(theme.lang, product.salePricePoisha)}
        </span>
      </span>
    );
  }
  return (
    <span className={`font-baloo ${main} font-bold`} style={{ color: dim ? '#64748b' : priceColor }}>
      {priceText(product, theme.lang, S, product.pricePoisha)}
    </span>
  );
}

function GridCard({
  product,
  theme,
  features,
  priceColor,
  S,
  slug,
}: {
  product: PublicProduct;
  theme: ShopTheme;
  features: ShopFeatures;
  priceColor: string;
  S: StorefrontStrings;
  slug: string;
}) {
  const dim = theme.cardOptions.stockStatus && !product.inStock;
  const badge = badgeFor(product, theme, S, features.condition);
  const warranty = warrantyLine(product, theme, S, features.warranty);
  return (
    <Link
      href={`/s/${slug}/p/${product.id}`}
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
        {product.salePricePoisha !== null && !dim && (
          <span className="absolute right-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
            -{nIn(theme.lang, product.discountPercent ?? 0)}%
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-3">
        <h3 className="font-grotesk text-[13px] font-semibold leading-[17px]">{product.name}</h3>
        {theme.cardOptions.specsPreview && product.specs.length > 0 && (
          <p className="text-[11px] text-slate-500">{specsPreview(product)}</p>
        )}
        <Price product={product} theme={theme} S={S} priceColor={priceColor} dim={dim} size="grid" />
        {warranty && (
          <p className="mt-auto flex items-center gap-1 pt-1 text-[11px] text-slate-500">
            <ShieldIcon size={11} stroke={dim ? '#94a3b8' : '#16a34a'} strokeWidth={2.4} />
            {warranty}
          </p>
        )}
      </div>
    </Link>
  );
}

function ListCard({
  product,
  theme,
  features,
  priceColor,
  S,
  slug,
}: {
  product: PublicProduct;
  theme: ShopTheme;
  features: ShopFeatures;
  priceColor: string;
  S: StorefrontStrings;
  slug: string;
}) {
  const dim = theme.cardOptions.stockStatus && !product.inStock;
  const badge = badgeFor(product, theme, S, features.condition);
  const warranty = warrantyLine(product, theme, S, features.warranty);
  const sub = [
    theme.cardOptions.specsPreview && product.specs.length > 0 ? specsPreview(product) : null,
    warranty,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link
      href={`/s/${slug}/p/${product.id}`}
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
          <Price product={product} theme={theme} S={S} priceColor={priceColor} dim={dim} size="list" />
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
    </Link>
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
