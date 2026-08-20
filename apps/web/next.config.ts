import type { NextConfig } from 'next';

/**
 * distDir is env-driven so a verification build can never write into the
 * directory a running `pnpm dev` is serving from — sharing `.next` between a
 * dev server and a production build corrupts both (chunk files disappear and
 * the dev server throws "Cannot find module './39.js'").
 *
 * Day-to-day use needs nothing: `pnpm dev` and `pnpm build` both use `.next`.
 * To build while a dev server is up, give it its own directory:
 *   NEXT_DIST_DIR=.next-verify pnpm build
 */
const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
};

export default nextConfig;
