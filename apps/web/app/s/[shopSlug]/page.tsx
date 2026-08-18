import type { Metadata } from 'next';
import Link from 'next/link';
import { getShopPage } from '@/lib/public-api';
import { formatTaka, toBengaliDigits } from '@/lib/format';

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

export default async function ShopPage({ params }: Props) {
  const { shopSlug } = await params;
  const { shop, products } = await getShopPage(shopSlug);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      {/* Shop identity */}
      <header className="mb-6 border-b border-gray-200 pb-5">
        <h1 className="text-2xl font-bold">{shop.name.bn}</h1>
        <p className="text-sm text-gray-500">{shop.name.en}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <a
            href={`tel:${shop.contactPhone}`}
            className="rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white"
          >
            📞 {shop.contactPhone}
          </a>
          <Link
            href={`/s/${shop.slug}/prices`}
            className="rounded-md border border-gray-300 px-3 py-1.5 font-medium"
          >
            📋 Price list
          </Link>
        </div>
      </header>

      {/* Courier / pickup info */}
      <section className="mb-6 rounded-lg bg-gray-100 p-4 text-sm leading-6">
        <p className="font-semibold">ডেলিভারি তথ্য</p>
        <p>
          ঢাকার ভিতরে courier: {formatTaka(shop.courierFees.insideDhakaPoisha)} ·
          ঢাকার বাইরে: {formatTaka(shop.courierFees.outsideDhakaPoisha)}
        </p>
        {shop.pickupPoint && <p>Pickup point: {shop.pickupPoint}</p>}
        {shop.pickupDiscountRules && <p>{shop.pickupDiscountRules}</p>}
      </section>

      {/* Product grid */}
      {products.length === 0 ? (
        <p className="py-12 text-center text-gray-500">
          কোনো product এখনো যোগ করা হয়নি।
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {products.map((product) => (
            <article
              key={product.id}
              className="flex flex-col rounded-lg border border-gray-200 bg-white p-3"
            >
              {product.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={product.images[0]}
                  alt={product.name}
                  loading="lazy"
                  className="mb-2 aspect-square w-full rounded-md object-cover"
                />
              ) : (
                <div className="mb-2 flex aspect-square w-full items-center justify-center rounded-md bg-gray-100 text-3xl">
                  📦
                </div>
              )}
              <h2 className="text-sm font-semibold leading-snug">{product.name}</h2>
              <p className="mt-1 text-base font-bold text-blue-700">
                {formatTaka(product.pricePoisha)}
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-1 pt-2 text-xs">
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    product.condition === 'new'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {product.condition === 'new' ? 'নতুন' : 'Used'}
                </span>
                {!product.inStock && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-700">
                    Stock out
                  </span>
                )}
                {product.warrantyMonths > 0 && (
                  <span className="text-gray-500">
                    Warranty {toBengaliDigits(product.warrantyMonths)} মাস
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <footer className="mt-10 border-t border-gray-200 pt-4 text-center text-xs text-gray-400">
        Powered by F-commerce OS
      </footer>
    </main>
  );
}
