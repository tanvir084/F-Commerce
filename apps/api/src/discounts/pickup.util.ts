/**
 * Pickup discount: what a buyer saves by collecting the order instead of
 * having it couriered. The shop sets one flat amount; a product may override
 * it (0 = this product is excluded from the offer).
 *
 * One resolver so the storefront, the product page and the seller's own
 * manual orders can never quote three different numbers.
 */
export function resolvePickupDiscount(
  product: { pickupDiscountPoisha?: number | null },
  shop: { pickupDiscountPoisha?: number | null },
): number {
  const own = product.pickupDiscountPoisha;
  if (typeof own === 'number') return Math.max(0, own);
  return Math.max(0, shop.pickupDiscountPoisha ?? 0);
}

/** Total saved on one order line picked up rather than shipped. */
export function pickupDiscountFor(
  product: { pickupDiscountPoisha?: number | null },
  shop: { pickupDiscountPoisha?: number | null },
  qty: number,
  channel: 'courier' | 'pickup',
): number {
  if (channel !== 'pickup') return 0;
  return resolvePickupDiscount(product, shop) * Math.max(0, qty);
}
