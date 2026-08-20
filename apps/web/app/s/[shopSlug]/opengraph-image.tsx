import { ImageResponse } from 'next/og';
import { getShopPage } from '@/lib/public-api';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * OG card for shop links shared on Facebook/Messenger — where most buyers
 * will encounter them. English text only: the OG font has no Bengali glyphs
 * (not even ৳), so prices are written "Tk".
 */
export default async function OgImage({
  params,
}: {
  params: Promise<{ shopSlug: string }>;
}) {
  const { shopSlug } = await params;
  const { shop, products } = await getShopPage(shopSlug);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
          color: 'white',
          fontSize: 64,
        }}
      >
        <div style={{ fontWeight: 700 }}>{shop.name.en}</div>
        <div style={{ fontSize: 30, marginTop: 16, opacity: 0.85 }}>
          Live catalogue · {products.length} products · Prices in Tk
        </div>
        <div style={{ fontSize: 24, marginTop: 40, opacity: 0.6 }}>
          {shop.contactPhone}
        </div>
      </div>
    ),
    size,
  );
}
