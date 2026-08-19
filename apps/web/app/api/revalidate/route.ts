import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

/**
 * On-demand cache purge so "Publish design" (and settings/discount changes)
 * reflect on the public storefront immediately instead of after the 60s
 * revalidate window. Revalidating a public page is idempotent and harmless,
 * so this endpoint needs no auth.
 */
export async function POST(req: NextRequest) {
  const { slug } = (await req.json().catch(() => ({}))) as { slug?: string };
  if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  revalidatePath(`/s/${slug}`);
  revalidatePath(`/s/${slug}/prices`);
  return NextResponse.json({ ok: true });
}
