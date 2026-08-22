/**
 * Structured data for search engines. Rendered as a plain script tag on the
 * server — no client JavaScript, no third-party call, no cost. What it buys:
 * price, availability and rating shown directly in Google results.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  // The payload contains seller-written text (product names, specs). Inside a
  // <script> tag JSON.stringify is NOT safe on its own: a "</script>" in any
  // string closes the tag and everything after it executes as markup. Escape
  // every "<" so seller input can never break out of the JSON context.
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
  );
}

interface ProductLike {
  id: string;
  name: string;
  category: string;
  condition: 'new' | 'pre-owned';
  pricePoisha: number;
  salePricePoisha: number | null;
  inStock: boolean;
  warrantyMonths: number;
  warrantyUnit?: 'days' | 'months' | 'years';
  specs: Array<{ label: string; value: string }>;
  images: string[];
  rating?: { average: number; count: number } | null;
}

interface ShopLike {
  name: { bn: string; en: string };
  slug: string;
  contactPhone: string;
  pickupPoint: string | null;
  features?: { warranty: boolean };
}

/** schema.org/Product with an Offer, and a rating when one exists. */
export function productJsonLd(
  product: ProductLike,
  shop: ShopLike,
  url: string,
): Record<string, unknown> {
  const price = product.salePricePoisha ?? product.pricePoisha;

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    category: product.category,
    ...(product.images.length > 0 ? { image: product.images } : {}),
    description: product.specs.map((s) => `${s.label}: ${s.value}`).join(', '),
    itemCondition:
      product.condition === 'new'
        ? 'https://schema.org/NewCondition'
        : 'https://schema.org/UsedCondition',
    brand: { '@type': 'Brand', name: shop.name.en },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'BDT',
      // schema.org wants a decimal string, not our integer poisha.
      price: (price / 100).toFixed(2),
      availability: product.inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: shop.name.en },
    },
    ...(product.rating && product.rating.count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: product.rating.average,
            reviewCount: product.rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(shop.features?.warranty !== false && product.warrantyMonths > 0
      ? {
          additionalProperty: {
            '@type': 'PropertyValue',
            name: 'Warranty',
            value: (() => {
              const unit = product.warrantyUnit ?? 'months';
              const word = product.warrantyMonths === 1 ? unit.slice(0, -1) : unit;
              return `${product.warrantyMonths} ${word}`;
            })(),
          },
        }
      : {}),
  };
}

/** schema.org/Store for the shop landing page. */
export function shopJsonLd(
  shop: ShopLike,
  url: string,
  productCount: number,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: shop.name.en,
    alternateName: shop.name.bn,
    url,
    telephone: shop.contactPhone,
    ...(shop.pickupPoint
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: shop.pickupPoint,
            addressCountry: 'BD',
          },
        }
      : {}),
    currenciesAccepted: 'BDT',
    paymentAccepted: 'Cash on Delivery, bKash, Nagad',
    makesOffer: { '@type': 'Offer', itemOffered: { '@type': 'Product' } },
    description: `${shop.name.en} — ${productCount} products with live prices.`,
  };
}
