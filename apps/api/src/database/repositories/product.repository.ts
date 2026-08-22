import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Product, ProductCondition, ProductDocument } from '../../schemas';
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
