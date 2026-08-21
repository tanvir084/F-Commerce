import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AbandonedCheckout,
  AbandonedCheckoutDocument,
  WishlistItem,
  WishlistItemDocument,
} from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class AbandonedCheckoutRepository {
  constructor(
    @InjectModel(AbandonedCheckout.name)
    private readonly model: Model<AbandonedCheckout>,
  ) {}

  /** Re-opening the same checkout refreshes it rather than piling up rows. */
  upsert(
    shopId: ShopId,
    input: { productId: ShopId; phone: string; name?: string; qty: number },
  ): Promise<AbandonedCheckoutDocument | null> {
    return this.model
      .findOneAndUpdate(
        { shopId, productId: input.productId, phone: input.phone },
        { $set: { ...input, shopId }, $unset: { handledAt: '', recoveredAt: '' } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      )
      .exec();
  }

  /** Still-open checkouts: not recovered, not yet followed up. */
  findOpen(shopId: ShopId): Promise<AbandonedCheckoutDocument[]> {
    return this.model
      .find({ shopId, recoveredAt: null, handledAt: null })
      .sort({ updatedAt: -1 })
      .limit(200)
      .exec();
  }

  /** Called when an order arrives — the checkout completed after all. */
  markRecovered(
    shopId: ShopId,
    phone: string,
    productIds: ShopId[],
  ): Promise<unknown> {
    return this.model
      .updateMany(
        { shopId, phone, productId: { $in: productIds }, recoveredAt: null },
        { $set: { recoveredAt: new Date() } },
      )
      .exec();
  }

  markHandled(shopId: ShopId, id: ShopId): Promise<AbandonedCheckoutDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: id, shopId },
        { $set: { handledAt: new Date() } },
        { new: true },
      )
      .exec();
  }
}

@Injectable()
export class WishlistRepository {
  constructor(
    @InjectModel(WishlistItem.name)
    private readonly model: Model<WishlistItem>,
  ) {}

  add(
    shopId: ShopId,
    customerId: ShopId,
    productId: ShopId,
    priceAtAddPoisha: number,
  ): Promise<WishlistItemDocument | null> {
    return this.model
      .findOneAndUpdate(
        { shopId, customerId, productId },
        { $setOnInsert: { shopId, customerId, productId, priceAtAddPoisha } },
        { new: true, upsert: true },
      )
      .exec();
  }

  remove(shopId: ShopId, customerId: ShopId, productId: ShopId): Promise<unknown> {
    return this.model.deleteOne({ shopId, customerId, productId }).exec();
  }

  findByCustomer(shopId: ShopId, customerId: ShopId): Promise<WishlistItemDocument[]> {
    return this.model
      .find({ shopId, customerId })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
  }

  /** Everyone watching this product — the audience for a price drop. */
  findByProduct(shopId: ShopId, productId: ShopId): Promise<WishlistItemDocument[]> {
    return this.model.find({ shopId, productId }).limit(2000).exec();
  }

  countForProduct(shopId: ShopId, productId: ShopId): Promise<number> {
    return this.model.countDocuments({ shopId, productId }).exec();
  }

  markNotified(ids: Types.ObjectId[], pricePoisha: number): Promise<unknown> {
    return this.model
      .updateMany(
        { _id: { $in: ids } },
        { $set: { lastNotifiedPricePoisha: pricePoisha } },
      )
      .exec();
  }
}
