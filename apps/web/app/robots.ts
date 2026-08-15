import type { MetadataRoute } from 'next';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3000';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Dashboard is private; /v/ pages are semi-private (unguessable slugs).
      disallow: ['/dashboard', '/v/'],
    },
    sitemap: `${WEB_URL}/sitemap.xml`,
  };
}
