'use client';

/**
 * The buyer's basket, kept per shop in localStorage.
 *
 * Deliberately client-only: a guest has no account to hang a server-side
 * cart on, and ~90% of checkouts are guests. Scoped by shop slug so two
 * shops open in two tabs never see each other's basket.
 */
export interface CartLine {
  productId: string;
  variantId?: string;
  qty: number;
  /** Snapshot for rendering — the server always re-prices on submit. */
  name: string;
  variantLabel?: string;
  pricePoisha: number;
  image?: string;
}

const key = (shopSlug: string) => `fc_cart_${shopSlug}`;

/** Same product AND same variant is the same line. */
function sameLine(a: CartLine, b: { productId: string; variantId?: string }) {
  return a.productId === b.productId && (a.variantId ?? '') === (b.variantId ?? '');
}

export function readCart(shopSlug: string): CartLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key(shopSlug));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    // Never trust storage: a stale or hand-edited value must not crash the
    // storefront, so anything unexpected reads as an empty basket.
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (l): l is CartLine =>
        !!l &&
        typeof (l as CartLine).productId === 'string' &&
        typeof (l as CartLine).qty === 'number' &&
        (l as CartLine).qty > 0,
    );
  } catch {
    return [];
  }
}

function write(shopSlug: string, lines: CartLine[]): CartLine[] {
  try {
    window.localStorage.setItem(key(shopSlug), JSON.stringify(lines));
    // Same-tab listeners: the storage event only fires in OTHER tabs.
    window.dispatchEvent(new CustomEvent('fc-cart', { detail: shopSlug }));
  } catch {
    /* private mode or a full quota — the basket just will not persist */
  }
  return lines;
}

export const MAX_QTY_PER_LINE = 20;

export function addToCart(shopSlug: string, line: CartLine): CartLine[] {
  const lines = readCart(shopSlug);
  const existing = lines.find((l) => sameLine(l, line));
  if (existing) {
    existing.qty = Math.min(MAX_QTY_PER_LINE, existing.qty + line.qty);
    // Refresh the snapshot: the price may have changed since it was added.
    existing.pricePoisha = line.pricePoisha;
    return write(shopSlug, lines);
  }
  return write(shopSlug, [...lines, line]);
}

export function setQty(
  shopSlug: string,
  target: { productId: string; variantId?: string },
  qty: number,
): CartLine[] {
  const lines = readCart(shopSlug)
    .map((l) =>
      sameLine(l, target)
        ? { ...l, qty: Math.max(0, Math.min(MAX_QTY_PER_LINE, qty)) }
        : l,
    )
    .filter((l) => l.qty > 0);
  return write(shopSlug, lines);
}

export function removeLine(
  shopSlug: string,
  target: { productId: string; variantId?: string },
): CartLine[] {
  return write(
    shopSlug,
    readCart(shopSlug).filter((l) => !sameLine(l, target)),
  );
}

export function clearCart(shopSlug: string): CartLine[] {
  return write(shopSlug, []);
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.qty, 0);
}

export function cartSubtotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.pricePoisha * l.qty, 0);
}

/** What the API wants — the snapshot fields are for rendering only. */
export function toOrderItems(lines: CartLine[]) {
  return lines.map((l) => ({
    productId: l.productId,
    ...(l.variantId ? { variantId: l.variantId } : {}),
    qty: l.qty,
  }));
}
