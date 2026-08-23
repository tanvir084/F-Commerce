/** Pure coupon rules — no database, so every branch is unit-testable. */

export interface CouponLike {
  type: 'percent' | 'flat';
  value: number;
  minOrderPoisha: number;
  maxDiscountPoisha: number;
  categories: string[];
  productIds: string[];
  startsAt: Date;
  endsAt: Date;
  active: boolean;
  usageLimit: number;
  usedCount: number;
}

export interface CouponContext {
  subtotalPoisha: number;
  productId: string;
  category: string;
  /** How many times this phone already used the coupon. */
  usedByPhone: number;
  usageLimitPerPhone: number;
  now?: Date;
  /**
   * Cart subtotal of the items this coupon actually covers. A "10% off
   * routers" code on a basket of a router and an SSD discounts the router
   * only. Defaults to subtotalPoisha for a single-item order.
   */
  eligibleSubtotalPoisha?: number;
}

export type CouponRejection =
  | 'not_found'
  | 'inactive'
  | 'not_started'
  | 'expired'
  | 'exhausted'
  | 'already_used'
  | 'below_minimum'
  | 'not_applicable';

export const COUPON_MESSAGES: Record<CouponRejection, string> = {
  not_found: 'This coupon code is not valid',
  inactive: 'This coupon is no longer active',
  not_started: 'This coupon is not active yet',
  expired: 'This coupon has expired',
  exhausted: 'This coupon has been fully used',
  already_used: 'You have already used this coupon',
  below_minimum: 'Your order is below this coupon’s minimum',
  not_applicable: 'This coupon does not apply to this product',
};

export type CouponCheck =
  | { ok: true; discountPoisha: number }
  | { ok: false; reason: CouponRejection };

/** Discount for a qualifying coupon, never more than the subtotal. */
export function couponDiscount(
  coupon: Pick<CouponLike, 'type' | 'value' | 'maxDiscountPoisha'>,
  subtotalPoisha: number,
): number {
  const raw =
    coupon.type === 'percent'
      ? Math.floor((subtotalPoisha * coupon.value) / 100)
      : coupon.value;
  const capped =
    coupon.type === 'percent' && coupon.maxDiscountPoisha > 0
      ? Math.min(raw, coupon.maxDiscountPoisha)
      : raw;
  return Math.max(0, Math.min(capped, subtotalPoisha));
}

export function checkCoupon(
  coupon: CouponLike | null,
  ctx: CouponContext,
): CouponCheck {
  if (!coupon) return { ok: false, reason: 'not_found' };
  if (!coupon.active) return { ok: false, reason: 'inactive' };

  const now = ctx.now ?? new Date();
  if (coupon.startsAt.getTime() > now.getTime()) {
    return { ok: false, reason: 'not_started' };
  }
  if (coupon.endsAt.getTime() < now.getTime()) {
    return { ok: false, reason: 'expired' };
  }
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
    return { ok: false, reason: 'exhausted' };
  }
  if (
    ctx.usageLimitPerPhone > 0 &&
    ctx.usedByPhone >= ctx.usageLimitPerPhone
  ) {
    return { ok: false, reason: 'already_used' };
  }
  if (ctx.subtotalPoisha < coupon.minOrderPoisha) {
    return { ok: false, reason: 'below_minimum' };
  }

  // Empty scope = the whole catalogue.
  const scoped = coupon.categories.length > 0 || coupon.productIds.length > 0;
  if (scoped) {
    const matches =
      coupon.categories.includes(ctx.category.toLowerCase().trim()) ||
      coupon.productIds.includes(ctx.productId);
    if (!matches) return { ok: false, reason: 'not_applicable' };
  }

  const discountPoisha = couponDiscount(
    coupon,
    ctx.eligibleSubtotalPoisha ?? ctx.subtotalPoisha,
  );
  if (discountPoisha <= 0) return { ok: false, reason: 'not_applicable' };
  return { ok: true, discountPoisha };
}
