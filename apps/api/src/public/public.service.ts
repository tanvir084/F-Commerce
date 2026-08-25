import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_WARRANTY_EXCLUSIONS, ShopDocument } from '../schemas';
import { ShopRepository } from '../database/repositories/shop.repository';
import { OrderRepository } from '../database/repositories/order.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { UsedUnitRepository } from '../database/repositories/used-unit.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { FILE_STORAGE, FileStorage } from '../storage/storage.interface';
import { OrdersService } from '../orders/orders.service';
import { VerificationService } from '../orders/verification.service';
import { BlocklistService } from '../orders/blocklist.service';
import { CustomersService } from '../customers/customers.service';
import { normalizeTheme } from '../shop/theme.util';
import { resolveFeatures, resolveTrustBadges } from '../shop/features.util';
import { soldOutToday } from '../catalogue/availability.util';
import { shopOpenState } from '../shop/shop-hours.util';
import { computeSale } from '../discounts/pricing.util';
import { resolvePickupDiscount } from '../discounts/pickup.util';
import { variantLabel } from '../catalogue/variants.util';
import { CouponsService } from '../coupons/coupons.service';
import { StockAlertRepository } from '../database/repositories/stock-alert.repository';
import { ReviewRepository } from '../database/repositories/review.repository';
import { ReviewsService } from '../reviews/reviews.service';
import { PushService } from '../push/push.service';
import { ComebackService } from '../comeback/comeback.service';
import { normalizeBdPhone } from '../orders/screenshot.util';
import { CouponPreviewDto, NotifyMeDto, PublicOrderDto } from './dto/public-order.dto';

/**
 * Buyer-facing reads. No auth: everything returned here is meant to be public.
 * Never expose emails, internal ids beyond what pages need, or exact stock.
 */
@Injectable()
export class PublicService {
  constructor(
    private readonly shops: ShopRepository,
    private readonly products: ProductRepository,
    private readonly usedUnits: UsedUnitRepository,
    private readonly discounts: DiscountRepository,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly orders: OrdersService,
    private readonly verification: VerificationService,
    private readonly orderDocs: OrderRepository,
    private readonly blocklist: BlocklistService,
    private readonly customers: CustomersService,
    private readonly coupons: CouponsService,
    private readonly stockAlerts: StockAlertRepository,
    private readonly reviews: ReviewRepository,
    private readonly reviewsService: ReviewsService,
    private readonly push: PushService,
    private readonly comeback: ComebackService,
  ) {}

  /** A checkout the buyer started but did not finish. */
  async recordAbandoned(
    slug: string,
    dto: { productId: string; phone: string; name?: string; qty?: number },
  ) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    const shopId = shop._id.toString();

    // A buyer this shop blocked is not a lead worth chasing.
    if (await this.blocklist.isBlocked(shopId, dto.phone)) {
      return { saved: false };
    }
    return this.comeback.recordAbandoned(shopId, dto);
  }

  /** Browser push opt-in, scoped to this shop. */
  async subscribePush(
    slug: string,
    dto: { endpoint: string; keys: { p256dh: string; auth: string }; phone?: string },
  ) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    return this.push.subscribe(shop._id.toString(), dto);
  }

  /** Public reviews for one product. */
  async productReviews(slug: string, productId: string) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    return this.reviewsService.listForProduct(shop._id.toString(), productId);
  }

  /** Write a review — refused unless this phone ordered this product here. */
  async createReview(
    slug: string,
    productId: string,
    dto: { phone: string; rating: number; text?: string },
  ) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    return this.reviewsService.create(shop._id.toString(), productId, dto);
  }

  /** Live check while the buyer types a code — claims nothing. */
  async previewCoupon(slug: string, dto: CouponPreviewDto) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    return this.coupons.preview(shop._id.toString(), dto);
  }

  /** "Tell me when it's back" — a phone number, no account. */
  async notifyMe(slug: string, productId: string, dto: NotifyMeDto) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    const shopId = shop._id.toString();

    const product = await this.products.findById(shopId, productId);
    if (!product) throw new NotFoundException('Product not found');
    if (product.stock > 0) {
      throw new BadRequestException('This product is in stock — you can order now');
    }
    if (await this.blocklist.isBlocked(shopId, dto.phone)) {
      // Same neutral treatment as a blocked order.
      return { saved: true };
    }

    await this.stockAlerts.upsert(shopId, {
      productId,
      phone: normalizeBdPhone(dto.phone),
      name: dto.name?.trim(),
    });
    return { saved: true };
  }

  /** Storefront + price list data for /s/[slug]. */
  async shopPage(slug: string) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');

    const [products, campaigns, ratings] = await Promise.all([
      this.products.findAll(shop._id),
      this.discounts.findActive(shop._id),
      this.reviews.ratings(shop._id),
    ]);
    // The first active campaign with any banner content drives the promo card.
    const promo = campaigns.find((c) => c.bannerText?.trim() || c.bannerImage);
    const banner = promo
      ? {
          text: promo.bannerText?.trim() || null,
          image: promo.bannerImage ? this.storage.publicUrl(promo.bannerImage) : null,
          // Only a flash sale sets this; the storefront counts down to it.
          endsAt: promo.showCountdown ? promo.endsAt : null,
        }
      : null;

    return {
      shop: {
        ...this.shopView(shop),
        // Kept for older clients; the promo object below is the new shape.
        activeBanner: banner?.text ?? null,
        promo: banner,
      },
      products: products.map((p) => {
        const sale = computeSale(p, campaigns);
        // Paused for today: unavailable in every sense, including pre-order.
        // A seller who taps "sold out" wants no orders, not a different
        // kind of order.
        const pausedToday = soldOutToday(p);
        return {
          id: p._id.toString(),
          name: p.name,
          category: p.category,
          condition: p.condition,
          pricePoisha: p.pricePoisha,
          salePricePoisha: sale?.salePricePoisha ?? null,
          discountPercent: sale?.discountPercent ?? null,
          inStock: p.stock > 0 && !pausedToday,
          /** Back tomorrow — a different message from "out of stock". */
          soldOutToday: pausedToday,
          // Out of stock but still orderable, against a promised date.
          preOrder:
            !pausedToday && p.stock <= 0 && p.preOrderEnabled
              ? {
                  expectedAt: p.preOrderExpectedAt ?? null,
                  advancePoisha: p.preOrderAdvancePoisha ?? 0,
                }
              : null,
          options: (p.options ?? []).map((o) => ({ name: o.name, values: o.values })),
          variants: (p.variants ?? []).map((v) => ({
            id: v._id?.toString() ?? '',
            values: v.values,
            label: variantLabel(v),
            pricePoisha: v.pricePoisha,
            // Exact per-variant stock stays private, like the product's does.
            inStock: v.stock > 0 && !pausedToday,
          })),
          warrantyMonths: p.warrantyMonths,
          warrantyUnit: p.warrantyUnit ?? 'months',
          warrantyNotes: p.warrantyNotes,
          // Resolved: the product's own amount, else the shop default.
          pickupDiscountPoisha: resolvePickupDiscount(p, shop),
          specs: p.specs.map((s) => ({ label: s.label, value: s.value })),
          images: p.images.map((key) => this.storage.publicUrl(key)),
          rating: ratings.get(p._id.toString()) ?? null,
        };
      }),
    };
  }

  /**
   * Buyer order request from the storefront. Creates a `requested` order
   * (stock untouched) the seller confirms/rejects in the dashboard.
   */
  async createOrderRequest(slug: string, dto: PublicOrderDto) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');

    if (dto.channel === 'courier' && !dto.address?.trim()) {
      throw new BadRequestException('Address is required for courier delivery');
    }

    // Blocked buyers get a neutral message: a real customer knows to call,
    // an abuser learns nothing about why the order failed.
    if (await this.blocklist.isBlocked(shop._id.toString(), dto.buyerPhone)) {
      throw new ForbiddenException(
        'Could not place this order online — please call the shop',
      );
    }

    const shopId = shop._id.toString();

    // One shape from here down: a "buy now" and a full basket differ only in
    // how many lines arrive, so nothing below has to care which it was.
    const items =
      dto.items && dto.items.length > 0
        ? dto.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            qty: i.qty,
          }))
        : dto.productId
          ? [{ productId: dto.productId, variantId: dto.variantId, qty: dto.qty ?? 1 }]
          : [];
    if (items.length === 0) {
      throw new BadRequestException('Add something to the order first');
    }

    // Claim the coupon BEFORE creating the order so two simultaneous
    // checkouts can never over-redeem it; released again if the order fails.
    const applied = dto.couponCode?.trim()
      ? await this.coupons.claim(shopId, {
          code: dto.couponCode,
          items,
          phone: dto.buyerPhone,
        })
      : null;

    // RTO shield: does this phone have to prove intent first? Decided before
    // the order exists so the decision is stored on it from the start.
    const shield = await this.verification.decide(shop, dto.buyerPhone);

    let order;
    try {
      order = await this.orders.createRequest(shopId, {
        shield,
        items,
        buyerName: dto.buyerName,
        buyerPhone: dto.buyerPhone,
        channel: dto.channel,
        area: dto.area,
        address: dto.address?.trim() || undefined,
        district: dto.district,
        thana: dto.thana?.trim() || undefined,
        courierFees: {
          insideDhakaPoisha: shop.courierFees.insideDhakaPoisha,
          outsideDhakaPoisha: shop.courierFees.outsideDhakaPoisha,
        },
        coupon: applied
          ? { code: applied.code, discountPoisha: applied.discountPoisha }
          : undefined,
      });
    } catch (err) {
      if (applied) await this.coupons.release(shopId, applied);
      throw err;
    }

    // The buyer came back and finished — take them off the follow-up list.
    // Awaited so the seller never sees a lead that has already converted;
    // settleAbandoned swallows its own errors, so this cannot fail the order.
    await this.comeback.settleAbandoned(
      shopId,
      dto.buyerPhone,
      items.map((i) => i.productId),
    );

    if (applied) {
      await this.coupons.recordRedemption(
        shopId,
        applied,
        order.id,
        dto.buyerPhone,
      );
    }

    // Remember the buyer (name/phone/address) against this shop so a later
    // sign-up claims the same record instead of creating a duplicate.
    await this.customers.rememberGuest(shop._id.toString(), {
      name: dto.buyerName,
      phone: dto.buyerPhone,
      address: dto.address,
    });

    // A shielded order gets its code straight away. Best-effort: an SMS
    // failure leaves the order in place; the buyer can ask for a resend.
    if (shield?.otpRequired) {
      const doc = await this.orderDocs.findById(shopId, order.id);
      if (doc) await this.verification.sendOtp(doc, shop.name.bn);
    }

    // Confirmation payload for the buyer — no internal fields, and never the
    // reasons the shield fired.
    return {
      orderId: order.id,
      status: order.status,
      subtotalPoisha: order.subtotalPoisha,
      courierPoisha: order.courierPoisha,
      codDuePoisha: order.codDuePoisha,
      couponCode: order.couponCode,
      couponDiscountPoisha: order.couponDiscountPoisha,
      shop: { name: shop.name, contactPhone: shop.contactPhone },
      // Read the order's own record, not the shield decision: a pre-order
      // requires an advance without the shield firing at all. Reasons are
      // deliberately not exposed — the buyer is never told why.
      verification: order.verification
        ? {
            otpRequired: order.verification.otpRequired,
            advanceRequiredPoisha: order.verification.advanceRequiredPoisha,
          }
        : null,
    };
  }

  // ---- RTO shield: buyer proves intent -------------------------------------

  async verifyOrderOtp(slug: string, orderId: string, phone: string, code: string) {
    const shop = await this.requireShop(slug);
    return this.verification.verifyOtp(shop, orderId, phone, code);
  }

  async resendOrderOtp(slug: string, orderId: string, phone: string) {
    const shop = await this.requireShop(slug);
    return this.verification.resendOtp(shop, orderId, phone);
  }

  async claimOrderAdvance(
    slug: string,
    orderId: string,
    dto: { phone: string; method: 'bkash' | 'nagad'; trxId: string },
  ) {
    const shop = await this.requireShop(slug);
    return this.verification.claimAdvance(shop, orderId, dto.phone, dto);
  }

  private async requireShop(slug: string): Promise<ShopDocument> {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    return shop;
  }

  trackOrder(token: string) {
    return this.orders.trackByToken(token);
  }

  /** Trust page for /v/[publicSlug]. */
  async verifyUnit(publicSlug: string) {
    const unit = await this.usedUnits.findByPublicSlug(publicSlug);
    if (!unit) throw new NotFoundException('Verification link not found');

    // Scoped reads using the ids stored on the unit itself.
    const product = await this.products.findById(unit.shopId, unit.productId);
    const shop = await this.shops.findById(unit.shopId);
    if (!product || !shop) throw new NotFoundException('Verification link not found');

    // Per-unit override wins over the product default (seller can grant e.g.
    // a 10-day warranty on one unit while the product default is 1 month).
    const warranty = unit.warrantyOverride ?? {
      value: product.warrantyMonths,
      unit: product.warrantyUnit ?? ('months' as const),
    };
    const warrantyEnd =
      unit.warrantyStart && warranty.value > 0
        ? addDuration(unit.warrantyStart, warranty.value, warranty.unit)
        : null;

    // The number the buyer actually wants when they scan: is this still
    // covered, and for how much longer. Computed here rather than in the
    // browser so the answer does not depend on the phone's clock.
    const now = Date.now();
    const daysLeft = warrantyEnd
      ? Math.ceil((warrantyEnd.getTime() - now) / 86_400_000)
      : null;

    return {
      unit: {
        healthPercent: unit.healthPercent ?? null,
        grade: unit.grade ?? null,
        testNotes: unit.testNotes ?? null,
        soldAt: unit.soldAt ?? null,
        warrantyStart: unit.warrantyStart ?? null,
        warrantyEnd,
        warrantyDaysLeft: daysLeft,
        warrantyActive: daysLeft !== null && daysLeft > 0,
        warranty,
        serials: (unit.serials ?? []).map((s) => ({
          label: s.label ?? '',
          value: s.value,
        })),
        images: (unit.images ?? []).map((key) => this.storage.publicUrl(key)),
      },
      product: {
        name: product.name,
        category: product.category,
        condition: product.condition,
        warrantyMonths: product.warrantyMonths,
        warrantyUnit: product.warrantyUnit ?? 'months',
        warrantyNotes: product.warrantyNotes ?? null,
      },
      shop: {
        name: shop.name,
        slug: shop.slug,
        contactPhone: shop.contactPhone,
        features: resolveFeatures(shop),
      },
      warrantyExclusions: shop.warrantyExclusions ?? DEFAULT_WARRANTY_EXCLUSIONS,
    };
  }

  /** Slugs for the sitemap — verification slugs are deliberately excluded. */
  async allShopSlugs() {
    const shops = await this.shops.findAllSlugs();
    return shops.map((s) => ({
      slug: s.slug,
      updatedAt: (s as unknown as { updatedAt: Date }).updatedAt,
    }));
  }

  private shopView(shop: ShopDocument) {
    return {
      name: shop.name,
      slug: shop.slug,
      contactPhone: shop.contactPhone,
      tagline: shop.tagline ?? null,
      pickupPoint: shop.pickupPoint ?? null,
      courierFees: {
        insideDhakaPoisha: shop.courierFees.insideDhakaPoisha,
        outsideDhakaPoisha: shop.courierFees.outsideDhakaPoisha,
      },
      whatsapp: shop.whatsapp ?? null,
      messenger: shop.messenger ?? null,
      pickupDiscountPoisha: shop.pickupDiscountPoisha ?? 0,
      pickupDiscountRules: shop.pickupDiscountRules ?? null,
      // Only surfaced when the seller actually filled a number in.
      advancePayment:
        shop.advancePayment?.bkash || shop.advancePayment?.nagad
          ? {
              bkash: shop.advancePayment.bkash || null,
              nagad: shop.advancePayment.nagad || null,
              instructions: shop.advancePayment.instructions || null,
            }
          : null,
      bannerImage: shop.bannerImage ? this.storage.publicUrl(shop.bannerImage) : null,
      notice: shop.notice?.active ? { text: shop.notice.text, tone: shop.notice.tone } : null,
      otpLoginEnabled: shop.otpLoginEnabled ?? false,
      facebookPixelId: shop.facebookPixelId || null,
      features: resolveFeatures(shop),
      // Computed here, never in the browser: a buyer's phone clock must not
      // decide whether a shop is open.
      hours: shopOpenState(shop),
      trustBadges: resolveTrustBadges(shop),
      pushPublicKey: this.push.enabled ? this.push.publicKey : null,
      theme: normalizeTheme(shop.theme),
    };
  }
}

function addDuration(
  start: Date,
  value: number,
  unit: 'days' | 'months' | 'years',
): Date {
  const d = new Date(start);
  if (unit === 'days') d.setDate(d.getDate() + value);
  else if (unit === 'years') d.setFullYear(d.getFullYear() + value);
  else d.setMonth(d.getMonth() + value);
  return d;
}
