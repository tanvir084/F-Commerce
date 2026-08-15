import type { MetadataRoute } from 'next';
import { getAllShopSlugs } from '@/lib/public-api';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000';

/**
 * Public shop pages only. Verification URLs (/v/…) are deliberately excluded:
 * their slugs are unguessable tokens handed out per physical unit.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const shops = await getAllShopSlugs();

  return shops.flatMap((shop) => [
    {
      url: `${WEB_URL}/s/${shop.slug}`,
      lastModified: shop.updatedAt,
      changeFrequency: 'daily' as const,
    },
    {
      url: `${WEB_URL}/s/${shop.slug}/prices`,
      lastModified: shop.updatedAt,
      changeFrequency: 'daily' as const,
    },
  ]);
}
