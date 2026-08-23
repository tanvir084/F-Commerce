import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Product,
  ProductCondition,
  ProductDocument,
  ProductOption,
  ProductVariant,
} from '../../schemas';
import { ShopId } from './shop.repository';

export interface CreateProductInput {
  name: string;
  category: string;
  condition: ProductCondition;
  pricePoisha: number;
  stock?: number;
  warrantyMonths?: number;
  warrantyNotes?: string;
  /** null = follow the shop's pickup discount. */
  pickupDiscountPoisha?: number | null;
  specs?: Array<{ label: string; value: string }>;
  preOrderEnabled?: boolean;
  preOrderExpectedAt?: Date | string | null;
  preOrderAdvancePoisha?: number;
  options?: ProductOption[];
  /** stock/buyPrice are optional here; the schema defaults them to 0. */
  variants?: Array<
    Pick<ProductVariant, 'values' | 'pricePoisha'> &
      Partial<Pick<ProductVariant, 'stock' | 'buyPricePoisha'>>
  >;
}

export interface ProductFilter {
  category?: string;
  condition?: ProductCondition;
  /** Case-insensitive substring match on the product name. */
  search?: string;
}

/**
 * Tenancy rule: every method takes shopId and every query is scoped by it.
 * A document belonging to another shop behaves exactly like a missing one.
 */
@Injectable()
export class ProductRepository {
  constructor(
    @InjectModel(Product.name) private readonly model: Model<Product>,
  ) {}

  create(shopId: ShopId, input: CreateProductInput): Promise<ProductDocument> {
    return this.model.create({ ...input, shopId });
  }

  findById(shopId: ShopId, productId: ShopId): Promise<ProductDocument | null> {
    return this.model
      .findOne({ _id: productId, shopId, deletedAt: null })
      .exec();
  }

  findAll(shopId: ShopId, filter: ProductFilter = {}): Promise<ProductDocument[]> {
    return this.model
      .find({
        shopId,
        deletedAt: null,
        ...(filter.category ? { category: filter.category.toLowerCase() } : {}),
        ...(filter.condition ? { condition: filter.condition } : {}),
        ...(filter.search
          ? { name: { $regex: escapeRegex(filter.search), $options: 'i' } }
          : {}),
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * Move stock for one sellable unit. With a variantId the variant row moves
   * and the product's derived stock is recomputed from all rows; without one
   * the product's own stock moves. Either way stock never goes below zero.
   *
   * Done as a read-modify-write because the derived aggregate has to stay
   * consistent with the rows — single API instance, so no contention today.
   */
  async adjustStock(
    shopId: ShopId,
    productId: ShopId,
    variantId: string | null,
    delta: number,
  ): Promise<ProductDocument | null> {
    const product = await this.findById(shopId, productId);
    if (!product) return null;

    if (!variantId || product.variants.length === 0) {
      return this.updateById(shopId, productId, {
        stock: Math.max(0, product.stock + delta),
      });
    }

    // toObject() first: spreading a Mongoose sub-document copies its internals
    // instead of its fields, and the write silently does nothing.
    const current = product.toObject().variants as ProductVariant[];
    const variants = current.map((v) =>
      v._id?.toString() === variantId
        ? { ...v, stock: Math.max(0, v.stock + delta) }
        : v,
    );
    return this.updateById(shopId, productId, {
      variants,
      stock: variants.reduce((sum, v) => sum + v.stock, 0),
    } as never);
  }

  updateById(
    shopId: ShopId,
    productId: ShopId,
    patch: Partial<CreateProductInput> & { images?: string[] },
  ): Promise<ProductDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: productId, shopId, deletedAt: null },
        { $set: patch },
        { new: true, runValidators: true },
      )
      .exec();
  }

  /** Soft delete — the document stays for audit/history but leaves all queries. */
  softDeleteById(
    shopId: ShopId,
    productId: ShopId,
  ): Promise<ProductDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: productId, shopId, deletedAt: null },
        { $set: { deletedAt: new Date() } },
        { new: true },
      )
      .exec();
  }
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
