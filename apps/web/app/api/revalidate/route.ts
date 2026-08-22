import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

/**
 * On-demand cache purge so "Publish design" (and settings/discount changes)
 * reflect on the public storefront immediately instead of after the 60s
 * revalidate window.
 *
 * Revalidating a public page is idempotent and reveals nothing, so this needs
 * no auth — but it is unauthenticated *work*, so it is rate limited per IP to
 * keep it from being used to churn the cache of every shop at once.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return true;
  recent.push(now);
  hits.set(ip, recent);

  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return false;
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (rateLimited(ip)) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  const { slug } = (await req.json().catch(() => ({}))) as { slug?: string };
  if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  revalidatePath(`/s/${slug}`);
  revalidatePath(`/s/${slug}/prices`);
  return NextResponse.json({ ok: true });
}
