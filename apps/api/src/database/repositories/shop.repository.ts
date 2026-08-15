import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Shop, ShopDocument } from '../../schemas';

export type ShopId = Types.ObjectId | string;

export interface CreateShopInput {
  name: { bn: string; en: string };
  slug: string;
  contactPhone: string;
  pickupPoint?: string;
  courierFees?: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
  pickupDiscountRules?: string;
}

@Injectable()
export class ShopRepository {
  constructor(
    @InjectModel(Shop.name) private readonly model: Model<Shop>,
  ) {}

  create(input: CreateShopInput): Promise<ShopDocument> {
    return this.model.create(input);
  }

  findById(shopId: ShopId): Promise<ShopDocument | null> {
    return this.model.findById(shopId).exec();
  }

  /** Public storefront lookup (Week 3) — slug is the public identifier. */
  findBySlug(slug: string): Promise<ShopDocument | null> {
    return this.model.findOne({ slug }).exec();
  }

  async slugExists(slug: string): Promise<boolean> {
    return (await this.model.exists({ slug })) !== null;
  }

  /** For the public sitemap. */
  findAllSlugs(): Promise<Pick<ShopDocument, 'slug'>[]> {
    return this.model.find({}, { slug: 1, updatedAt: 1 }).exec();
  }

  updateById(
    shopId: ShopId,
    patch: Partial<CreateShopInput>,
  ): Promise<ShopDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  /** Used only to roll back a half-finished signup. */
  deleteById(shopId: ShopId): Promise<ShopDocument | null> {
    return this.model.findByIdAndDelete(shopId).exec();
  }
}
