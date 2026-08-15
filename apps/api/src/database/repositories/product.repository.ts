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
  pickupDiscountPoisha?: number;
  specs?: Array<{ label: string; value: string }>;
}

export interface ProductFilter {
  category?: string;
  condition?: ProductCondition;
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
    return this.model.findOne({ _id: productId, shopId }).exec();
  }

  findAll(shopId: ShopId, filter: ProductFilter = {}): Promise<ProductDocument[]> {
    return this.model
      .find({
        shopId,
        ...(filter.category ? { category: filter.category.toLowerCase() } : {}),
        ...(filter.condition ? { condition: filter.condition } : {}),
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  updateById(
    shopId: ShopId,
    productId: ShopId,
    patch: Partial<CreateProductInput>,
  ): Promise<ProductDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: productId, shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  deleteById(shopId: ShopId, productId: ShopId): Promise<ProductDocument | null> {
    return this.model.findOneAndDelete({ _id: productId, shopId }).exec();
  }
}
