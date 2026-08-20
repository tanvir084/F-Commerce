import type { Metadata } from 'next';
import Link from 'next/link';
import { getShopPage } from '@/lib/public-api';
import { normalizeTheme, resolveTheme } from '@/lib/theme';
import { storefrontStrings } from '@/lib/storefront-i18n';
import { MyOrders } from '@/components/MyOrders';

interface Props {
  params: Promise<{ shopSlug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shopSlug } = await params;
  const { shop } = await getShopPage(shopSlug);
  return {
    title: `${shop.name.bn} — my orders`,
    robots: { index: false },
  };
}

export default async function MyOrdersPage({ params }: Props) {
  const { shopSlug } = await params;
  const { shop } = await getShopPage(shopSlug, { noStore: true });
  const theme = normalizeTheme(shop.theme);
  const { palette, accent, accentText } = resolveTheme(theme);
  const S = storefrontStrings(theme.lang);

  return (
    <main
      className="mx-auto max-w-md sm:my-8 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-xl"
      style={{ background: palette.pageBg }}
    >
      <header
        className="flex items-center gap-3 px-5 py-4"
        style={{ background: palette.header, color: palette.headerText }}
      >
        <Link href={`/s/${shop.slug}`} className="text-sm font-semibold opacity-90">
          {S.backToShop}
        </Link>
        <span className="font-baloo ml-auto text-sm font-bold">{S.myOrders}</span>
      </header>

      <div className="px-4 py-5">
        <MyOrders
          slug={shop.slug}
          lang={theme.lang}
          accent={accent}
          accentText={accentText}
          shopPhone={shop.contactPhone}
        />
      </div>
    </main>
  );
}
