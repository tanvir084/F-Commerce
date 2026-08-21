import { ImageResponse } from 'next/og';
import { ALL_FEATURES_ON, getShopPage } from '@/lib/public-api';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Per-product share card. This is what a buyer sees when the seller (or a
 * happy customer) drops a product link into a Facebook group or Messenger —
 * the single highest-leverage surface for a Facebook-commerce shop.
 *
 * English + Latin digits only: the OG runtime font carries no Bengali
 * glyphs — even the ৳ sign renders as an empty box — so prices are written
 * "Tk 1,665", which is how they are written in Bangladesh anyway.
 */
export default async function ProductOgImage({
  params,
}: {
  params: Promise<{ shopSlug: string; productId: string }>;
}) {
  const { shopSlug, productId } = await params;
  const { shop, products } = await getShopPage(shopSlug);
  const product = products.find((p) => p.id === productId);

  if (!product) {
    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#0f172a',
            color: '#ffffff',
            fontSize: 56,
            fontWeight: 700,
          }}
        >
          {shop.name.en}
        </div>
      ),
      size,
    );
  }

  const price = product.salePricePoisha ?? product.pricePoisha;
  const taka = (poisha: number) =>
    `Tk ${Math.round(poisha / 100).toLocaleString('en-US')}`;
  const features = shop.features ?? ALL_FEATURES_ON;
  const isUsed = product.condition === 'pre-owned';
  const image = product.images[0];

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: '#0f172a',
          color: '#ffffff',
        }}
      >
        {/* Product photo, or a branded block when there is none */}
        <div
          style={{
            width: 500,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
          }}
        >
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
            <img
              src={image}
              width={500}
              height={630}
              style={{ width: 500, height: 630, objectFit: 'cover' }}
            />
          ) : (
            <div style={{ fontSize: 120, fontWeight: 800, opacity: 0.35 }}>
              {shop.name.en.charAt(0)}
            </div>
          )}
        </div>

        {/* Details */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            padding: '52px 48px',
          }}
        >
          <div style={{ display: 'flex', gap: 12 }}>
            {features.condition && (
              <div
                style={{
                  display: 'flex',
                  background: isUsed ? '#b45309' : '#16a34a',
                  borderRadius: 999,
                  padding: '8px 20px',
                  fontSize: 22,
                  fontWeight: 700,
                }}
              >
                {isUsed ? 'PRE-OWNED' : 'NEW'}
              </div>
            )}
            {product.salePricePoisha !== null && (
              <div
                style={{
                  display: 'flex',
                  background: '#dc2626',
                  borderRadius: 999,
                  padding: '8px 20px',
                  fontSize: 22,
                  fontWeight: 800,
                }}
              >
                {product.discountPercent ?? 0}% OFF
              </div>
            )}
          </div>

          <div
            style={{
              fontSize: 52,
              fontWeight: 800,
              lineHeight: 1.15,
              marginTop: 28,
              display: 'flex',
            }}
          >
            {product.name.length > 62
              ? `${product.name.slice(0, 62)}…`
              : product.name}
          </div>

          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 24 }}>
            {product.salePricePoisha !== null && (
              <div
                style={{
                  fontSize: 30,
                  color: '#94a3b8',
                  textDecoration: 'line-through',
                  display: 'flex',
                }}
              >
                {taka(product.pricePoisha)}
              </div>
            )}
            <div style={{ fontSize: 68, fontWeight: 800, color: '#fbbf24', display: 'flex' }}>
              {taka(price)}
            </div>
          </div>

          {features.warranty && product.warrantyMonths > 0 && (
            <div style={{ fontSize: 26, color: '#cbd5e1', marginTop: 14, display: 'flex' }}>
              Warranty {product.warrantyMonths} {product.warrantyUnit ?? 'months'}
            </div>
          )}

          {/* Shop identity */}
          <div
            style={{
              marginTop: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              borderTop: '1px solid #1e293b',
              paddingTop: 24,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                background: '#f59e0b',
                color: '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 30,
                fontWeight: 800,
              }}
            >
              {shop.name.en.charAt(0)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 27, fontWeight: 700, display: 'flex' }}>
                {shop.name.en}
              </div>
              <div style={{ fontSize: 21, color: '#94a3b8', display: 'flex' }}>
                {shop.contactPhone}
              </div>
            </div>
            {!product.inStock && (
              <div
                style={{
                  marginLeft: 'auto',
                  display: 'flex',
                  background: '#7f1d1d',
                  borderRadius: 10,
                  padding: '8px 18px',
                  fontSize: 21,
                  fontWeight: 700,
                }}
              >
                STOCK OUT
              </div>
            )}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
