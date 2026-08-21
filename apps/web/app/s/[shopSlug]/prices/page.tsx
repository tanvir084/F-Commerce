import type { Metadata } from 'next';
import Link from 'next/link';
import { ALL_FEATURES_ON, getShopPage } from '@/lib/public-api';
import { normalizeTheme } from '@/lib/theme';
import { storefrontStrings, takaIn } from '@/lib/storefront-i18n';
import { ListIcon } from '@/components/icons';

interface Props {
  params: Promise<{ shopSlug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shopSlug } = await params;
  const { shop } = await getShopPage(shopSlug);
  return {
    title: `Price list — ${shop.name.bn}`,
    description: `${shop.name.bn} live price list (আজকের দাম).`,
  };
}

/**
 * Deliberately text-first and image-free: buyers open this on cheap phones
 * over mobile data. Grouped by category, updated live from the catalogue.
 */
export default async function PriceListPage({ params }: Props) {
  const { shopSlug } = await params;
  const { shop, products } = await getShopPage(shopSlug);
  const showCondition = (shop.features ?? ALL_FEATURES_ON).condition;
  const lang = normalizeTheme(shop.theme).lang;
  const S = storefrontStrings(lang);

  const byCategory = new Map<string, typeof products>();
  for (const product of products) {
    const list = byCategory.get(product.category) ?? [];
    list.push(product);
    byCategory.set(product.category, list);
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <header className="mb-5">
        <Link href={`/s/${shop.slug}`} className="text-sm text-blue-600 hover:underline">
          ← {shop.name.bn}
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <ListIcon size={18} stroke="#0f172a" />
          {S.priceList}
        </h1>
        <p className="text-sm text-gray-500">
          {S.call} <a href={`tel:${shop.contactPhone}`} className="font-medium text-blue-600">{shop.contactPhone}</a>
        </p>
      </header>

      {byCategory.size === 0 && (
        <p className="py-14 text-center text-sm text-gray-500">{S.noProducts}</p>
      )}

      {[...byCategory.entries()].map(([category, items]) => (
        <section key={category} className="mb-5">
          <h2 className="mb-1 border-b border-gray-300 pb-1 text-sm font-bold uppercase tracking-wide text-gray-600">
            {category}
          </h2>
          <ul className="divide-y divide-gray-100">
            {items.map((product) => (
              <li key={product.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span>
                  {product.name}
                  {showCondition && product.condition === 'pre-owned' && (
                    <span className="ml-1 text-xs text-amber-600">{S.usedTag}</span>
                  )}
                  {!product.inStock && (
                    <span className="ml-1 text-xs text-red-500">{S.stockOutTag}</span>
                  )}
                </span>
                {product.salePricePoisha !== null ? (
                  <span className="whitespace-nowrap">
                    <span className="mr-1.5 text-xs text-gray-400 line-through">
                      {takaIn(lang, product.pricePoisha)}
                    </span>
                    <span className="font-semibold text-red-700">
                      {takaIn(lang, product.salePricePoisha)}
                    </span>
                  </span>
                ) : (
                  <span className="whitespace-nowrap font-semibold">
                    {takaIn(lang, product.pricePoisha)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <p className="mt-8 text-center text-xs text-gray-400">
        {S.priceNote} · Powered by F-commerce OS
      </p>
    </main>
  );
}
