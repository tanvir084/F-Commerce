import { checkCoupon, couponDiscount, CouponLike } from './coupon.util';

const day = 86_400_000;
const base: CouponLike = {
  type: 'percent',
  value: 10,
  minOrderPoisha: 0,
  maxDiscountPoisha: 0,
  categories: [],
  productIds: [],
  startsAt: new Date(Date.now() - day),
  endsAt: new Date(Date.now() + day),
  active: true,
  usageLimit: 0,
  usedCount: 0,
};

const ctx = {
  subtotalPoisha: 100_000,
  productId: 'p1',
  category: 'router',
  usedByPhone: 0,
  usageLimitPerPhone: 1,
};

describe('coupon rules', () => {
  describe('couponDiscount', () => {
    it('computes percent and flat amounts', () => {
      expect(couponDiscount({ type: 'percent', value: 10, maxDiscountPoisha: 0 }, 100_000)).toBe(10_000);
      expect(couponDiscount({ type: 'flat', value: 15_000, maxDiscountPoisha: 0 }, 100_000)).toBe(15_000);
    });

    it('honours the cap on percent coupons', () => {
      expect(
        couponDiscount({ type: 'percent', value: 50, maxDiscountPoisha: 20_000 }, 100_000),
      ).toBe(20_000);
    });

    it('never exceeds the order, and never goes negative', () => {
      expect(couponDiscount({ type: 'flat', value: 500_000, maxDiscountPoisha: 0 }, 100_000)).toBe(100_000);
      expect(couponDiscount({ type: 'flat', value: 0, maxDiscountPoisha: 0 }, 100_000)).toBe(0);
    });

    it('rounds down so a discount can never create a fraction of a poisha', () => {
      expect(couponDiscount({ type: 'percent', value: 33, maxDiscountPoisha: 0 }, 1_001)).toBe(330);
    });
  });

  describe('checkCoupon', () => {
    it('accepts a valid storewide coupon', () => {
      expect(checkCoupon(base, ctx)).toEqual({ ok: true, discountPoisha: 10_000 });
    });

    it.each([
      ['not_found', null, {}],
      ['inactive', { active: false }, {}],
      ['not_started', { startsAt: new Date(Date.now() + day) }, {}],
      ['expired', { endsAt: new Date(Date.now() - 1) }, {}],
      ['exhausted', { usageLimit: 5, usedCount: 5 }, {}],
      ['already_used', {}, { usedByPhone: 1 }],
      ['below_minimum', { minOrderPoisha: 200_000 }, {}],
      ['not_applicable', { categories: ['ssd'] }, {}],
    ])('rejects with %s', (reason, patch, ctxPatch) => {
      const coupon = patch === null ? null : { ...base, ...(patch as object) };
      const res = checkCoupon(coupon, { ...ctx, ...(ctxPatch as object) });
      expect(res).toEqual({ ok: false, reason });
    });

    it('applies to a product listed by id even outside its category', () => {
      const coupon = { ...base, categories: ['ssd'], productIds: ['p1'] };
      expect(checkCoupon(coupon, ctx).ok).toBe(true);
    });

    it('allows repeat use when the per-phone limit is unlimited', () => {
      const res = checkCoupon(base, { ...ctx, usedByPhone: 9, usageLimitPerPhone: 0 });
      expect(res.ok).toBe(true);
    });

    it('treats an unlimited total quota as never exhausted', () => {
      expect(checkCoupon({ ...base, usageLimit: 0, usedCount: 999 }, ctx).ok).toBe(true);
    });

    it('matches categories case-insensitively', () => {
      const coupon = { ...base, categories: ['router'] };
      expect(checkCoupon(coupon, { ...ctx, category: 'Router' }).ok).toBe(true);
    });
  });
});
