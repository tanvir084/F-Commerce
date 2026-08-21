import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AbandonedCheckoutDocument,
  WishlistItemDocument,
} from '../schemas';
import {
  AbandonedCheckoutRepository,
  WishlistRepository,
} from '../database/repositories/comeback.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { CustomerRepository } from '../database/repositories/customer.repository';
import { computeSale } from '../discounts/pricing.util';
import { isValidBdPhone, normalizeBdPhone } from '../orders/screenshot.util';
import { PushService } from '../push/push.service';
import { FILE_STORAGE, FileStorage } from '../storage/storage.interface';
import { Inject } from '@nestjs/common';

@Injectable()
export class ComebackService {
  private readonly logger = new Logger('Comeback');

  constructor(
    private readonly abandoned: AbandonedCheckoutRepository,
    private readonly wishlist: WishlistRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
    private readonly customers: CustomerRepository,
    private readonly push: PushService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /** Effective price a buyer would pay right now, discounts included. */
  private async effectivePrice(shopId: string, productId: string) {
    const product = await this.products.findById(shopId, productId);
    if (!product) return null;
    const campaigns = await this.discounts.findActive(shopId);
    const sale = computeSale(product, campaigns);
    return {
      product,
      pricePoisha: sale?.salePricePoisha ?? product.pricePoisha,
    };
  }

  // ---- abandoned checkouts -----------------------------------------------

  /**
   * Records a checkout the buyer started but did not finish. Called from the
   * storefront once a valid phone has been entered — that is the moment the
   * buyer chose to share it.
   */
  async recordAbandoned(
    shopId: string,
    dto: { productId: string; phone: string; name?: string; qty?: number },
  ) {
    const phone = normalizeBdPhone(dto.phone);
    if (!isValidBdPhone(phone)) return { saved: false };

    const product = await this.products.findById(shopId, dto.productId);
    if (!product) throw new NotFoundException('Product not found');

    await this.abandoned.upsert(shopId, {
      productId: dto.productId,
      phone,
      name: dto.name?.trim() || undefined,
      qty: dto.qty && dto.qty > 0 ? dto.qty : 1,
    });
    return { saved: true };
  }

  /** An order arrived — close any matching open checkout automatically. */
  async settleAbandoned(shopId: string, phone: string, productIds: string[]) {
    if (productIds.length === 0) return;
    await this.abandoned
      .markRecovered(shopId, normalizeBdPhone(phone), productIds)
      .catch((err: Error) =>
        this.logger.warn(`Could not settle abandoned checkout: ${err.message}`),
      );
  }

  async listAbandoned(shopId: string) {
    const rows = await this.abandoned.findOpen(shopId);
    const products = await this.products.findAll(shopId, {});
    const byId = new Map(products.map((p) => [p._id.toString(), p]));

    return rows.map((row: AbandonedCheckoutDocument) => {
      const product = byId.get(row.productId.toString());
      return {
        id: row._id.toString(),
        productId: row.productId.toString(),
        productName: product?.name ?? 'Deleted product',
        pricePoisha: product?.pricePoisha ?? 0,
        inStock: (product?.stock ?? 0) > 0,
        phone: row.phone,
        name: row.name ?? null,
        qty: row.qty,
        startedAt: (row as unknown as { updatedAt: Date }).updatedAt,
      };
    });
  }

  async markAbandonedHandled(shopId: string, id: string) {
    const updated = await this.abandoned.markHandled(shopId, id);
    if (!updated) throw new NotFoundException('Checkout not found');
    return { ok: true };
  }

  // ---- wishlist -----------------------------------------------------------

  async addToWishlist(shopId: string, customerId: string, productId: string) {
    const current = await this.effectivePrice(shopId, productId);
    if (!current) throw new NotFoundException('Product not found');
    await this.wishlist.add(shopId, customerId, productId, current.pricePoisha);
    return { saved: true };
  }

  async removeFromWishlist(shopId: string, customerId: string, productId: string) {
    await this.wishlist.remove(shopId, customerId, productId);
    return { removed: true };
  }

  /** The buyer's saved products, priced as they stand today. */
  async listWishlist(shopId: string, customerId: string) {
    const items = await this.wishlist.findByCustomer(shopId, customerId);
    if (items.length === 0) return [];

    const [products, campaigns] = await Promise.all([
      this.products.findAll(shopId, {}),
      this.discounts.findActive(shopId),
    ]);
    const byId = new Map(products.map((p) => [p._id.toString(), p]));

    return items
      .map((item: WishlistItemDocument) => {
        const product = byId.get(item.productId.toString());
        if (!product) return null;
        const sale = computeSale(product, campaigns);
        const pricePoisha = sale?.salePricePoisha ?? product.pricePoisha;
        return {
          productId: product._id.toString(),
          name: product.name,
          pricePoisha,
          originalPricePoisha: product.pricePoisha,
          priceAtAddPoisha: item.priceAtAddPoisha,
          // Positive only: a price that went up is not a "drop".
          droppedByPoisha: Math.max(0, item.priceAtAddPoisha - pricePoisha),
          inStock: product.stock > 0,
          image: product.images[0] ? this.storage.publicUrl(product.images[0]) : null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }

  async wishlistCount(shopId: string, productId: string) {
    return this.wishlist.countForProduct(shopId, productId);
  }

  /**
   * Announces a genuine price drop to everyone watching the product.
   *
   * Deliberately conservative: only notifies buyers whose saved price is
   * actually higher than the new one, and never repeats the same price, so a
   * seller nudging a price up and down cannot spam anyone.
   */
  async notifyPriceDrop(shopId: string, productId: string, newPricePoisha: number) {
    const watchers = await this.wishlist.findByProduct(shopId, productId);
    if (watchers.length === 0) return { notified: 0 };

    const due = watchers.filter(
      (w) =>
        newPricePoisha < w.priceAtAddPoisha &&
        w.lastNotifiedPricePoisha !== newPricePoisha,
    );
    if (due.length === 0) return { notified: 0 };

    const product = await this.products.findById(shopId, productId);
    if (!product) return { notified: 0 };

    let notified = 0;
    for (const item of due) {
      const customer = await this.customers.findById(shopId, item.customerId);
      if (!customer) continue;
      const result = await this.push.sendToPhone(shopId, customer.phone, {
        title: 'দাম কমেছে 🔻',
        body: `${product.name} এখন ৳${Math.round(newPricePoisha / 100)}`,
      });
      if (result.sent > 0) notified += 1;
    }

    await this.wishlist
      .markNotified(
        due.map((d) => d._id),
        newPricePoisha,
      )
      .catch(() => undefined);

    return { notified };
  }
}
