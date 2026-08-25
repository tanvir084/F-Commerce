import { randomBytes } from 'node:crypto';
import {
  SNIFFED_IMAGE_EXT,
  sniffImageType,
} from '../common/image-sniff.util';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ProductDocument, UsedUnitDocument } from '../schemas';
import {
  ProductRepository,
  ProductFilter,
} from '../database/repositories/product.repository';
import { UsedUnitRepository } from '../database/repositories/used-unit.repository';
import { OrderRepository } from '../database/repositories/order.repository';
import { soldOutToday } from './availability.util';
import { nextShopMidnight } from '../common/shop-time';
import { FILE_STORAGE, FileStorage } from '../storage/storage.interface';
import { PlanService } from '../billing/plan.service';
import { ComebackService } from '../comeback/comeback.service';
import { ReembedService } from '../engine/reembed.service';
import { CreateProductDto } from './dto/create-product.dto';
import {
  aggregateFromVariants,
  normaliseVariants,
  variantLabel,
} from './variants.util';
import { UpdateProductDto } from './dto/update-product.dto';
import { CreateUsedUnitDto } from './dto/create-used-unit.dto';
import { UpdateUsedUnitDto } from './dto/update-used-unit.dto';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES_PER_PRODUCT = 8;
const MAX_IMAGES_PER_UNIT = 4;

@Injectable()
export class CatalogueService {
  constructor(
    private readonly products: ProductRepository,
    private readonly usedUnits: UsedUnitRepository,
    private readonly orders: OrderRepository,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly plans: PlanService,
    private readonly comeback: ComebackService,
    private readonly reembed: ReembedService,
  ) {}

  // ---- products -----------------------------------------------------------

  async createProduct(shopId: string, dto: CreateProductDto) {
    // Catalogue size is a plan limit; an expired shop is read-only.
    const existing = await this.products.findAll(shopId, {});
    await this.plans.assertCanAddProduct(shopId, existing.length);

    const product = await this.products.create(shopId, withVariantAggregates(dto));
    this.reembed.entityChanged(shopId, product._id.toString());
    return this.productView(product);
  }

  async listProducts(shopId: string, filter: ProductFilter) {
    const docs = await this.products.findAll(shopId, filter);
    return docs.map((p) => this.productView(p));
  }

  async getProduct(shopId: string, productId: string) {
    const product = await this.products.findById(shopId, productId);
    if (!product) throw new NotFoundException('Product not found');

    const units = await this.usedUnits.findAllByProduct(shopId, productId);
    return {
      ...this.productView(product),
      usedUnits: units.map((u) => this.unitView(u)),
    };
  }

  async updateProduct(shopId: string, productId: string, dto: UpdateProductDto) {
    // Read the old price first so a genuine drop can be told apart from a
    // rise or an unrelated edit.
    const before = await this.products.findById(shopId, productId);
    const product = await this.products.updateById(
      shopId,
      productId,
      withVariantAggregates(dto, before ?? undefined),
    );
    if (!product) throw new NotFoundException('Product not found');
    this.reembed.entityChanged(shopId, productId);

    if (before && product.pricePoisha < before.pricePoisha) {
      // Best-effort: nobody's price edit should fail because a push did.
      void this.comeback
        .notifyPriceDrop(shopId, productId, product.pricePoisha)
        .catch(() => undefined);
    }
    return this.productView(product);
  }

  async deleteProduct(shopId: string, productId: string) {
    const product = await this.products.softDeleteById(shopId, productId);
    if (!product) throw new NotFoundException('Product not found');
    // Soft-deleted → ingest sees it as gone and drops its chunk.
    this.reembed.entityChanged(shopId, productId);
    return { deleted: true };
  }

  // ---- product images -----------------------------------------------------

  async addImage(
    shopId: string,
    productId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    if (!file) throw new BadRequestException('Attach an image file');
    // Sniff the content, never the client's header — a text/HTML payload
    // renamed to .png must not land in a publicly served directory.
    const sniffed = sniffImageType(file.buffer);
    if (!sniffed) {
      throw new BadRequestException('Only JPEG, PNG or WebP images are allowed');
    }
    const ext = SNIFFED_IMAGE_EXT[sniffed];
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image exceeds the 5 MB limit');
    }

    const product = await this.products.findById(shopId, productId);
    if (!product) throw new NotFoundException('Product not found');
    if (product.images.length >= MAX_IMAGES_PER_PRODUCT) {
      throw new BadRequestException(
        `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images`,
      );
    }

    const key = `products/${productId}/${randomBytes(8).toString('base64url')}.${ext}`;
    await this.storage.put(key, file.buffer, sniffed);

    const updated = await this.products.updateById(shopId, productId, {
      images: [...product.images, key],
    });
    if (!updated) throw new NotFoundException('Product not found');
    return this.productView(updated);
  }

  async removeImage(shopId: string, productId: string, key: string) {
    const product = await this.products.findById(shopId, productId);
    if (!product) throw new NotFoundException('Product not found');
    if (!product.images.includes(key)) {
      throw new NotFoundException('Image not found on this product');
    }

    await this.storage.delete(key);
    const updated = await this.products.updateById(shopId, productId, {
      images: product.images.filter((k) => k !== key),
    });
    if (!updated) throw new NotFoundException('Product not found');
    return this.productView(updated);
  }

  /**
   * Sales that included this product, slimmed to what the seller needs to
   * recognise one: who bought it and when. This is the picker behind linking
   * a QR-tagged unit to the order it was handed over on.
   */
  async ordersForProduct(shopId: string, productId: string) {
    const orders = await this.orders.findByProduct(shopId, productId);
    return orders.map((o) => ({
      id: o._id.toString(),
      buyerName: o.buyerName,
      buyerPhone: o.buyerPhone,
      status: o.status,
      placedAt: o.placedAt ?? null,
    }));
  }

  /**
   * "Sold out for today" — one tap, and it clears itself at the shop's next
   * local midnight. The expiry is computed here rather than sent by the
   * client: a seller should not have to think about dates, and a browser in
   * the wrong timezone should not be able to pick the wrong one.
   */
  async setSoldOutToday(shopId: string, productId: string, soldOut: boolean) {
    const product = await this.products.updateById(shopId, productId, {
      soldOutUntil: soldOut ? nextShopMidnight(new Date()) : null,
    } as never);
    if (!product) throw new NotFoundException('Product not found');
    // The assistant must stop offering something the shop has run out of.
    this.reembed.entityChanged(shopId, productId);
    return this.productView(product);
  }

  // ---- used units ---------------------------------------------------------

  async addUnit(shopId: string, productId: string, dto: CreateUsedUnitDto) {
    const product = await this.products.findById(shopId, productId);
    if (!product) throw new NotFoundException('Product not found');

    await this.assertOrderExists(shopId, dto.orderId);
    const unit = await this.usedUnits.create(shopId, { ...dto, productId });
    return this.unitView(unit);
  }

  async updateUnit(shopId: string, unitId: string, dto: UpdateUsedUnitDto) {
    await this.assertOrderExists(shopId, dto.orderId);
    const unit = await this.usedUnits.updateById(shopId, unitId, {
      ...dto,
      // Unlinking clears the sale date but leaves any warranty already
      // running: the buyer has the unit, whatever the paperwork says.
      ...(dto.orderId === null ? { soldAt: null } : {}),
    } as never);
    if (!unit) throw new NotFoundException('Used unit not found');
    return this.unitView(unit);
  }

  /**
   * A unit linked to an order that does not exist would silently never start
   * its warranty, so refuse the link rather than store a dead reference. The
   * shopId lookup is also what stops a unit pointing at another shop's order.
   */
  private async assertOrderExists(shopId: string, orderId?: string | null) {
    if (!orderId) return;
    const order = await this.orders.findById(shopId, orderId);
    if (!order) throw new NotFoundException('Order not found');
  }

  /** Photos of the exact physical unit — shown on the verification page. */
  async addUnitImage(
    shopId: string,
    unitId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    if (!file) throw new BadRequestException('Attach an image file');
    // Sniff the content, never the client's header — a text/HTML payload
    // renamed to .png must not land in a publicly served directory.
    const sniffed = sniffImageType(file.buffer);
    if (!sniffed) {
      throw new BadRequestException('Only JPEG, PNG or WebP images are allowed');
    }
    const ext = SNIFFED_IMAGE_EXT[sniffed];
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image exceeds the 5 MB limit');
    }

    const unit = await this.usedUnits.findById(shopId, unitId);
    if (!unit) throw new NotFoundException('Used unit not found');
    if (unit.images.length >= MAX_IMAGES_PER_UNIT) {
      throw new BadRequestException(
        `A unit can have at most ${MAX_IMAGES_PER_UNIT} images`,
      );
    }

    const key = `units/${unitId}/${randomBytes(8).toString('base64url')}.${ext}`;
    await this.storage.put(key, file.buffer, sniffed);

    const updated = await this.usedUnits.updateById(shopId, unitId, {
      images: [...unit.images, key],
    });
    if (!updated) throw new NotFoundException('Used unit not found');
    return this.unitView(updated);
  }

  async removeUnitImage(shopId: string, unitId: string, key: string) {
    const unit = await this.usedUnits.findById(shopId, unitId);
    if (!unit) throw new NotFoundException('Used unit not found');
    if (!unit.images.includes(key)) {
      throw new NotFoundException('Image not found on this unit');
    }
    await this.storage.delete(key);
    const updated = await this.usedUnits.updateById(shopId, unitId, {
      images: unit.images.filter((k) => k !== key),
    });
    if (!updated) throw new NotFoundException('Used unit not found');
    return this.unitView(updated);
  }

  async deleteUnit(shopId: string, unitId: string) {
    const unit = await this.usedUnits.softDeleteById(shopId, unitId);
    if (!unit) throw new NotFoundException('Used unit not found');
    return { deleted: true };
  }

  // ---- views --------------------------------------------------------------

  private productView(p: ProductDocument) {
    return {
      id: p._id.toString(),
      name: p.name,
      category: p.category,
      condition: p.condition,
      pricePoisha: p.pricePoisha,
      stock: p.stock,
      preOrderEnabled: p.preOrderEnabled ?? false,
      soldOutToday: soldOutToday(p),
      soldOutUntil: p.soldOutUntil ?? null,
      preOrderExpectedAt: p.preOrderExpectedAt ?? null,
      preOrderAdvancePoisha: p.preOrderAdvancePoisha ?? 0,
      options: (p.options ?? []).map((o) => ({ name: o.name, values: o.values })),
      variants: (p.variants ?? []).map((v) => ({
        id: v._id?.toString() ?? '',
        values: v.values,
        label: variantLabel(v),
        pricePoisha: v.pricePoisha,
        stock: v.stock,
        buyPricePoisha: v.buyPricePoisha ?? 0,
      })),
      buyPricePoisha: p.buyPricePoisha ?? 0,
      warrantyMonths: p.warrantyMonths,
      warrantyUnit: p.warrantyUnit ?? 'months',
      warrantyNotes: p.warrantyNotes,
      // null = follow the shop default; the form renders that as blank.
      pickupDiscountPoisha: p.pickupDiscountPoisha ?? null,
      specs: p.specs.map((s) => ({ label: s.label, value: s.value })),
      images: p.images.map((key) => ({
        key,
        url: this.storage.publicUrl(key),
      })),
      createdAt: (p as unknown as { createdAt: Date }).createdAt,
    };
  }

  private unitView(u: UsedUnitDocument) {
    return {
      id: u._id.toString(),
      productId: u.productId.toString(),
      orderId: u.orderId?.toString() ?? null,
      soldAt: u.soldAt ?? null,
      healthPercent: u.healthPercent ?? null,
      grade: u.grade ?? null,
      testNotes: u.testNotes,
      warrantyStart: u.warrantyStart,
      warrantyOverride: u.warrantyOverride
        ? { value: u.warrantyOverride.value, unit: u.warrantyOverride.unit }
        : null,
      serials: (u.serials ?? []).map((s) => ({ label: s.label ?? '', value: s.value })),
      images: (u.images ?? []).map((key) => ({
        key,
        url: this.storage.publicUrl(key),
      })),
      publicSlug: u.publicSlug,
    };
  }
}

/**
 * Normalise an incoming options/variants pair and derive the product-level
 * price and stock from it. Those two fields stay authoritative for every
 * existing feature — sorting, discounts, price-drop alerts, "in stock" —
 * so nothing outside this file needs to know variants exist.
 *
 * `before` lets a partial update (say, just the name) keep the variants it
 * already has instead of silently flattening the product.
 */
function withVariantAggregates<T extends CreateProductDto | UpdateProductDto>(
  dto: T,
  before?: ProductDocument,
): T {
  if (dto.options === undefined && dto.variants === undefined) return dto;

  const { options, variants } = normaliseVariants(
    dto.options ?? before?.options,
    dto.variants ?? before?.variants,
  );
  if (variants.length === 0) {
    // Options cleared → back to a plain product keeping its own price/stock.
    return { ...dto, options: [], variants: [] };
  }
  return { ...dto, options, variants, ...aggregateFromVariants(variants) };
}
