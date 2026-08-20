import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  PushSubscriptionDocument,
  PushSubscriptionRecord,
} from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class PushRepository {
  constructor(
    @InjectModel(PushSubscriptionRecord.name)
    private readonly model: Model<PushSubscriptionRecord>,
  ) {}

  /** Re-subscribing from the same browser updates rather than duplicates. */
  upsert(
    shopId: ShopId,
    input: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      phone?: string;
    },
  ): Promise<PushSubscriptionDocument | null> {
    return this.model
      .findOneAndUpdate(
        { shopId, endpoint: input.endpoint },
        { $set: { ...input, shopId } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      )
      .exec();
  }

  findAll(shopId: ShopId): Promise<PushSubscriptionDocument[]> {
    return this.model.find({ shopId }).limit(5000).exec();
  }

  findByPhone(shopId: ShopId, phone: string): Promise<PushSubscriptionDocument[]> {
    return this.model.find({ shopId, phone }).limit(10).exec();
  }

  countForShop(shopId: ShopId): Promise<number> {
    return this.model.countDocuments({ shopId }).exec();
  }

  /** A browser that unsubscribed returns 404/410 — drop it for good. */
  deleteByEndpoint(endpoint: string): Promise<unknown> {
    return this.model.deleteOne({ endpoint }).exec();
  }

  markSent(ids: string[]): Promise<unknown> {
    return this.model
      .updateMany({ _id: { $in: ids } }, { $set: { lastSentAt: new Date() } })
      .exec();
  }
}
