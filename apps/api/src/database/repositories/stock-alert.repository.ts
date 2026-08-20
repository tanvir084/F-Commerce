import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { StockAlert, StockAlertDocument } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class StockAlertRepository {
  constructor(
    @InjectModel(StockAlert.name) private readonly model: Model<StockAlert>,
  ) {}

  /** Idempotent: asking twice is one request, and re-asking clears "notified". */
  upsert(
    shopId: ShopId,
    input: { productId: ShopId; phone: string; name?: string },
  ): Promise<StockAlertDocument | null> {
    return this.model
      .findOneAndUpdate(
        { shopId, productId: input.productId, phone: input.phone },
        { $set: { name: input.name }, $unset: { notifiedAt: '' } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      )
      .exec();
  }

  findPending(shopId: ShopId): Promise<StockAlertDocument[]> {
    return this.model
      .find({ shopId, notifiedAt: null })
      .sort({ createdAt: -1 })
      .limit(500)
      .exec();
  }

  markNotified(shopId: ShopId, id: ShopId): Promise<StockAlertDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: id, shopId },
        { $set: { notifiedAt: new Date() } },
        { new: true },
      )
      .exec();
  }
}
