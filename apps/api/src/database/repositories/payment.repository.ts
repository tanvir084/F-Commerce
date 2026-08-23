import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  PaymentStatus,
  SubscriptionPayment,
  SubscriptionPaymentDocument,
} from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class PaymentRepository {
  constructor(
    @InjectModel(SubscriptionPayment.name)
    private readonly model: Model<SubscriptionPayment>,
  ) {}

  create(
    shopId: ShopId,
    input: Omit<SubscriptionPayment, 'shopId' | 'status'>,
  ): Promise<SubscriptionPaymentDocument> {
    return this.model.create({ ...input, shopId, status: 'pending' });
  }

  /**
   * Cross-tenant by design: a transaction id is claimed once platform-wide,
   * so the same bKash receipt cannot be submitted from a second shop.
   */
  findByTrxId(trxId: string): Promise<SubscriptionPaymentDocument | null> {
    return this.model.findOne({ trxId }).exec();
  }

  findByShop(shopId: ShopId): Promise<SubscriptionPaymentDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: -1 }).limit(50).exec();
  }

  findById(id: ShopId): Promise<SubscriptionPaymentDocument | null> {
    return this.model.findById(id).exec();
  }

  /** Platform-wide queue — deliberately NOT shop-scoped (admin only). */
  findAllForAdmin(status?: PaymentStatus): Promise<SubscriptionPaymentDocument[]> {
    return this.model
      .find(status ? { status } : {})
      .sort({ createdAt: -1 })
      .limit(200)
      .exec();
  }

  review(
    id: ShopId,
    status: PaymentStatus,
    reviewNote?: string,
  ): Promise<SubscriptionPaymentDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: id, status: 'pending' },
        { $set: { status, reviewNote, reviewedAt: new Date() } },
        { new: true },
      )
      .exec();
  }
}
