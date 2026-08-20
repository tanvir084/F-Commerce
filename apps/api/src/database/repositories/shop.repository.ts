import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Shop, ShopDocument } from '../../schemas';

export type ShopId = Types.ObjectId | string;

export interface CreateShopInput {
  name: { bn: string; en: string };
  slug: string;
  contactPhone: string;
  tagline?: string;
  pickupPoint?: string;
  courierFees?: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
  pickupDiscountRules?: string;
  plan?: 'free' | 'standard' | 'pro';
  planStatus?: 'trial' | 'active' | 'expired';
  planExpiresAt?: Date;
  internal?: boolean;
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
    // Internal (platform-operator) shops never appear in the sitemap.
    return this.model
      .find({ internal: { $ne: true } }, { slug: 1, updatedAt: 1 })
      .exec();
  }

  /**
   * Settings patch. Typed as a partial Shop (minus the immutable slug) so
   * newer fields — banner, notice, courier keys — need no signature churn;
   * every caller validates its DTO first.
   */
  updateById(
    shopId: ShopId,
    patch: Partial<Omit<Shop, 'slug' | 'theme'>> & { theme?: unknown },
  ): Promise<ShopDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  /**
   * Platform-admin listing across ALL shops. The one deliberate exception to
   * the shopId rule — the caller is guarded by the superadmin role.
   */
  findAllForAdmin(q?: string): Promise<ShopDocument[]> {
    const base = { internal: { $ne: true } };
    const filter = q?.trim()
      ? {
          $or: [
            { slug: { $regex: q.trim(), $options: 'i' } },
            { 'name.en': { $regex: q.trim(), $options: 'i' } },
            { 'name.bn': { $regex: q.trim(), $options: 'i' } },
          ],
        }
      : {};
    return this.model
      .find({ ...base, ...filter })
      .sort({ createdAt: -1 })
      .limit(500)
      .exec();
  }

  /** Used only to roll back a half-finished signup. */
  deleteById(shopId: ShopId): Promise<ShopDocument | null> {
    return this.model.findByIdAndDelete(shopId).exec();
  }
}
