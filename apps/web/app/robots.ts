import type { MetadataRoute } from 'next';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Dashboard is private; /v/ is semi-private; buyer account pages
      // hold nothing a search engine should keep.
      disallow: ['/dashboard', '/v/', '/login', '/signup'],
    },
    sitemap: `${WEB_URL}/sitemap.xml`,
  };
}
