import type { MetadataRoute } from 'next';
import { getAllShopSlugs, getShopPage } from '@/lib/public-api';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000';

/**
 * Shop pages and every product page. Product URLs are where the long-tail
 * search traffic actually lands ("Archer C6 price in Bangladesh"), so leaving
 * them out was leaving free traffic on the table.
 *
 * Verification URLs (/v/…) stay excluded: their slugs are unguessable tokens
 * handed out per physical unit, and the pages are marked noindex too.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const shops = await getAllShopSlugs();

  const perShop = await Promise.all(
    shops.map(async (shop) => {
      const entries: MetadataRoute.Sitemap = [
        {
          url: `${WEB_URL}/s/${shop.slug}`,
          lastModified: shop.updatedAt,
          changeFrequency: 'daily' as const,
          priority: 0.8,
        },
        {
          url: `${WEB_URL}/s/${shop.slug}/prices`,
          lastModified: shop.updatedAt,
          changeFrequency: 'daily' as const,
          priority: 0.6,
        },
      ];

      // One bad shop must not empty the whole sitemap.
      try {
        const { products } = await getShopPage(shop.slug);
        for (const product of products) {
          entries.push({
            url: `${WEB_URL}/s/${shop.slug}/p/${product.id}`,
            lastModified: shop.updatedAt,
            changeFrequency: 'daily' as const,
            priority: 0.7,
          });
        }
      } catch {
        /* keep the shop's own pages listed */
      }
      return entries;
    }),
  );

  return perShop.flat();
}
