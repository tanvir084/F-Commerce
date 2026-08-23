import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CouponDocument } from '../schemas';
import { CouponRepository } from '../database/repositories/coupon.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { computeSale } from '../discounts/pricing.util';
import { resolveUnit } from '../catalogue/variants.util';
import { normalizeBdPhone } from '../orders/screenshot.util';
import {
  COUPON_MESSAGES,
  CouponLike,
  checkCoupon,
} from './coupon.util';

/** Result the checkout needs: the amount off, plus the code as stored. */
export interface AppliedCoupon {
  couponId: string;
  code: string;
  discountPoisha: number;
}

@Injectable()
export class CouponsService {
  constructor(
    private readonly coupons: CouponRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
  ) {}

  private toLike(coupon: CouponDocument): CouponLike {
    return {
      type: coupon.type,
      value: coupon.value,
      minOrderPoisha: coupon.minOrderPoisha,
      maxDiscountPoisha: coupon.maxDiscountPoisha,
      categories: coupon.categories,
      productIds: coupon.productIds.map((id) => id.toString()),
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      active: coupon.active,
      usageLimit: coupon.usageLimit,
      usedCount: coupon.usedCount,
    };
  }

  view(coupon: CouponDocument, now = Date.now()) {
    return {
      id: coupon._id.toString(),
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      minOrderPoisha: coupon.minOrderPoisha,
      maxDiscountPoisha: coupon.maxDiscountPoisha,
      categories: coupon.categories,
      productIds: coupon.productIds.map((id) => id.toString()),
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      active: coupon.active,
      usageLimit: coupon.usageLimit,
      usageLimitPerPhone: coupon.usageLimitPerPhone,
      usedCount: coupon.usedCount,
      running:
        coupon.active &&
        coupon.startsAt.getTime() <= now &&
        coupon.endsAt.getTime() >= now &&
        (coupon.usageLimit === 0 || coupon.usedCount < coupon.usageLimit),
    };
  }

  /**
   * Price one product line the way the storefront does (variant choice and
   * sale price included) so a coupon is always applied to the amount the
   * buyer actually sees.
   *
   * The variant matters twice over: a percentage is taken off the wrong
   * number without it, and a minimum-order rule judges the wrong subtotal.
   * On a variant product `resolveUnit` refuses to guess — better a clear
   * error than silently discounting the cheapest option.
   */
  /**
   * Price a whole basket the way the storefront does — variant choice and
   * sale price per line. One item is just a basket of one, so the single
   * and multi-item paths cannot drift apart.
   */
  private async priceCart(
    shopId: string,
    items: Array<{ productId: string; variantId?: string; qty: number }>,
  ) {
    const campaigns = await this.discounts.findActive(shopId);
    const lines = [];
    for (const line of items) {
      const product = await this.products.findById(shopId, line.productId);
      if (!product) throw new NotFoundException('Product not found');
      const chosen = resolveUnit(product, line.variantId);
      const sale = computeSale(
        { _id: product._id, category: product.category, pricePoisha: chosen.pricePoisha },
        campaigns,
      );
      const unit = sale?.salePricePoisha ?? chosen.pricePoisha;
      lines.push({
        productId: product._id.toString(),
        category: product.category,
        unit,
        subtotal: unit * line.qty,
      });
    }
    return {
      lines,
      subtotal: lines.reduce((sum, l) => sum + l.subtotal, 0),
    };
  }

  /**
   * Check a code without consuming it — powers the checkout preview.
   * Returns null-safe failures as a message rather than throwing 500s.
   */
  async preview(
    shopId: string,
    dto: {
      code: string;
      productId?: string;
      variantId?: string;
      qty?: number;
      phone?: string;
      /** A basket. Falls back to the single product for older clients. */
      items?: Array<{ productId: string; variantId?: string; qty: number }>;
    },
  ) {
    const items =
      dto.items && dto.items.length > 0
        ? dto.items
        : [{ productId: dto.productId!, variantId: dto.variantId, qty: dto.qty ?? 1 }];
    const { lines, subtotal } = await this.priceCart(shopId, items);

    const coupon = await this.coupons.findByCode(shopId, dto.code);
    const phone = dto.phone ? normalizeBdPhone(dto.phone) : '';
    const usedByPhone =
      coupon && phone
        ? await this.coupons.countRedemptionsByPhone(shopId, coupon._id, phone)
        : 0;

    // Which lines this code actually covers. An unscoped code covers the
    // whole basket; a scoped one discounts only what it names.
    const scoped =
      (coupon?.categories.length ?? 0) > 0 || (coupon?.productIds.length ?? 0) > 0;
    const eligible = !coupon
      ? lines
      : scoped
        ? lines.filter(
            (l) =>
              coupon.categories.includes(l.category.toLowerCase().trim()) ||
              coupon.productIds.some((id) => id.toString() === l.productId),
          )
        : lines;
    const eligibleSubtotal = eligible.reduce((sum, l) => sum + l.subtotal, 0);
    // Any eligible line satisfies the scope check inside checkCoupon.
    const scopeLine = eligible[0] ?? lines[0];

    const result = checkCoupon(coupon ? this.toLike(coupon) : null, {
      subtotalPoisha: subtotal,
      eligibleSubtotalPoisha: eligibleSubtotal,
      productId: scopeLine.productId,
      category: scopeLine.category,
      usedByPhone,
      usageLimitPerPhone: coupon?.usageLimitPerPhone ?? 0,
    });

    if (!result.ok) {
      return { valid: false as const, message: COUPON_MESSAGES[result.reason] };
    }
    return {
      valid: true as const,
      code: coupon!.code,
      discountPoisha: result.discountPoisha,
      subtotalAfterPoisha: subtotal - result.discountPoisha,
    };
  }

  /**
   * Validate AND claim one use. The claim is atomic, so a coupon limited to
   * N uses can never be redeemed N+1 times by simultaneous checkouts.
   */
  async claim(
    shopId: string,
    dto: {
      code: string;
      productId?: string;
      qty?: number;
      phone: string;
      variantId?: string;
      items?: Array<{ productId: string; variantId?: string; qty: number }>;
    },
  ): Promise<AppliedCoupon> {
    const preview = await this.preview(shopId, dto);
    if (!preview.valid) throw new BadRequestException(preview.message);

    const coupon = await this.coupons.findByCode(shopId, dto.code);
    if (!coupon) throw new BadRequestException(COUPON_MESSAGES.not_found);

    const claimed = await this.coupons.claimUse(shopId, coupon._id);
    if (!claimed) throw new BadRequestException(COUPON_MESSAGES.exhausted);

    return {
      couponId: coupon._id.toString(),
      code: coupon.code,
      discountPoisha: preview.discountPoisha,
    };
  }

  /** Links the use to the order once it exists. */
  async recordRedemption(
    shopId: string,
    applied: AppliedCoupon,
    orderId: string,
    phone: string,
  ) {
    await this.coupons.recordRedemption(shopId, {
      couponId: applied.couponId,
      orderId,
      phone: normalizeBdPhone(phone),
      amountPoisha: applied.discountPoisha,
    });
  }

  /** Give the use back when the order it was claimed for could not be created. */
  async release(shopId: string, applied: AppliedCoupon) {
    await this.coupons.releaseUse(shopId, applied.couponId).catch(() => undefined);
  }
}
