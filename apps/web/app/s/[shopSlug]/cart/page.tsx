import type { Metadata } from 'next';
import { getShopPage } from '@/lib/public-api';
import { normalizeTheme, resolveTheme } from '@/lib/theme';
import { CartView } from '@/components/CartView';

interface Props {
  params: Promise<{ shopSlug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shopSlug } = await params;
  const { shop } = await getShopPage(shopSlug);
  return { title: `${shop.name.bn} — bag`, robots: { index: false } };
}

export default async function CartPage({ params }: Props) {
  const { shopSlug } = await params;
  // Fresh: the buyer is about to pay these prices.
  const { shop } = await getShopPage(shopSlug, { noStore: true });
  const theme = normalizeTheme(shop.theme);
  const { palette, accent, accentText } = resolveTheme(theme);

  return (
    <main
      className="mx-auto max-w-3xl sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-xl"
      style={{ background: palette.pageBg }}
    >
      <CartView
        shopSlug={shop.slug}
        shopName={shop.name.bn}
        shopPhone={shop.contactPhone}
        courierFees={shop.courierFees}
        pickupPoint={shop.pickupPoint}
        pickupDiscountPoisha={shop.pickupDiscountPoisha}
        advancePayment={shop.advancePayment}
        lang={theme.lang}
        accent={accent}
        accentText={accentText}
        headerBg={palette.header}
        headerText={palette.headerText}
      />
    </main>
  );
}
