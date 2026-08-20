import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_WARRANTY_EXCLUSIONS, ShopDocument } from '../schemas';
import { ShopRepository } from '../database/repositories/shop.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { UsedUnitRepository } from '../database/repositories/used-unit.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { FILE_STORAGE, FileStorage } from '../storage/storage.interface';
import { OrdersService } from '../orders/orders.service';
import { BlocklistService } from '../orders/blocklist.service';
import { CustomersService } from '../customers/customers.service';
import { normalizeTheme } from '../shop/theme.util';
import { computeSale } from '../discounts/pricing.util';
import { PublicOrderDto } from './dto/public-order.dto';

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
    private readonly blocklist: BlocklistService,
    private readonly customers: CustomersService,
  ) {}

  /** Storefront + price list data for /s/[slug]. */
  async shopPage(slug: string) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');

    const [products, campaigns] = await Promise.all([
      this.products.findAll(shop._id),
      this.discounts.findActive(shop._id),
    ]);
    // The first active campaign with any banner content drives the promo card.
    const promo = campaigns.find((c) => c.bannerText?.trim() || c.bannerImage);
    const banner = promo
      ? {
          text: promo.bannerText?.trim() || null,
          image: promo.bannerImage ? this.storage.publicUrl(promo.bannerImage) : null,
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
        return {
          id: p._id.toString(),
          name: p.name,
          category: p.category,
          condition: p.condition,
          pricePoisha: p.pricePoisha,
          salePricePoisha: sale?.salePricePoisha ?? null,
          discountPercent: sale?.discountPercent ?? null,
          inStock: p.stock > 0,
          warrantyMonths: p.warrantyMonths,
          warrantyUnit: p.warrantyUnit ?? 'months',
          warrantyNotes: p.warrantyNotes,
          pickupDiscountPoisha: p.pickupDiscountPoisha,
          specs: p.specs.map((s) => ({ label: s.label, value: s.value })),
          images: p.images.map((key) => this.storage.publicUrl(key)),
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

    const order = await this.orders.createRequest(shop._id.toString(), {
      productId: dto.productId,
      qty: dto.qty,
      buyerName: dto.buyerName,
      buyerPhone: dto.buyerPhone,
      channel: dto.channel,
      area: dto.area,
      address: dto.address?.trim() || undefined,
      courierFees: {
        insideDhakaPoisha: shop.courierFees.insideDhakaPoisha,
        outsideDhakaPoisha: shop.courierFees.outsideDhakaPoisha,
      },
    });

    // Remember the buyer (name/phone/address) against this shop so a later
    // sign-up claims the same record instead of creating a duplicate.
    await this.customers.rememberGuest(shop._id.toString(), {
      name: dto.buyerName,
      phone: dto.buyerPhone,
      address: dto.address,
    });

    // Confirmation payload for the buyer — no internal fields.
    return {
      orderId: order.id,
      status: order.status,
      subtotalPoisha: order.subtotalPoisha,
      courierPoisha: order.courierPoisha,
      codDuePoisha: order.codDuePoisha,
      shop: { name: shop.name, contactPhone: shop.contactPhone },
    };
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

    return {
      unit: {
        healthPercent: unit.healthPercent,
        grade: unit.grade,
        testNotes: unit.testNotes ?? null,
        warrantyStart: unit.warrantyStart ?? null,
        warrantyEnd,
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
      pickupPoint: shop.pickupPoint ?? null,
      courierFees: {
        insideDhakaPoisha: shop.courierFees.insideDhakaPoisha,
        outsideDhakaPoisha: shop.courierFees.outsideDhakaPoisha,
      },
      pickupDiscountRules: shop.pickupDiscountRules ?? null,
      bannerImage: shop.bannerImage ? this.storage.publicUrl(shop.bannerImage) : null,
      notice: shop.notice?.active ? { text: shop.notice.text, tone: shop.notice.tone } : null,
      otpLoginEnabled: shop.otpLoginEnabled ?? false,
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
