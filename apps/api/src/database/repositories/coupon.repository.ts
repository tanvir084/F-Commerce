import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Coupon,
  CouponDocument,
  CouponRedemption,
  CouponRedemptionDocument,
} from '../../schemas';
import { ShopId } from './shop.repository';

export type CouponInput = Omit<Coupon, 'shopId' | 'usedCount'> & {
  productIds: ShopId[];
};

@Injectable()
export class CouponRepository {
  constructor(
    @InjectModel(Coupon.name) private readonly model: Model<Coupon>,
    @InjectModel(CouponRedemption.name)
    private readonly redemptions: Model<CouponRedemption>,
  ) {}

  create(shopId: ShopId, input: CouponInput): Promise<CouponDocument> {
    return this.model.create({ ...input, shopId, usedCount: 0 });
  }

  findAll(shopId: ShopId): Promise<CouponDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: -1 }).limit(200).exec();
  }

  findById(shopId: ShopId, id: ShopId): Promise<CouponDocument | null> {
    return this.model.findOne({ _id: id, shopId }).exec();
  }

  findByCode(shopId: ShopId, code: string): Promise<CouponDocument | null> {
    return this.model
      .findOne({ shopId, code: code.trim().toUpperCase() })
      .exec();
  }

  updateById(
    shopId: ShopId,
    id: ShopId,
    patch: Partial<CouponInput>,
  ): Promise<CouponDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: id, shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  deleteById(shopId: ShopId, id: ShopId): Promise<CouponDocument | null> {
    return this.model.findOneAndDelete({ _id: id, shopId }).exec();
  }

  /**
   * Claims one use atomically: the same filter that finds the coupon also
   * checks the remaining quota, so two simultaneous checkouts can never push
   * usedCount past usageLimit.
   */
  claimUse(shopId: ShopId, couponId: ShopId): Promise<CouponDocument | null> {
    return this.model
      .findOneAndUpdate(
        {
          _id: couponId,
          shopId,
          $or: [{ usageLimit: 0 }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }],
        },
        { $inc: { usedCount: 1 } },
        { new: true },
      )
      .exec();
  }

  releaseUse(shopId: ShopId, couponId: ShopId): Promise<unknown> {
    return this.model
      .updateOne({ _id: couponId, shopId }, { $inc: { usedCount: -1 } })
      .exec();
  }

  countRedemptionsByPhone(
    shopId: ShopId,
    couponId: ShopId,
    phone: string,
  ): Promise<number> {
    return this.redemptions.countDocuments({ shopId, couponId, phone }).exec();
  }

  recordRedemption(
    shopId: ShopId,
    input: {
      couponId: Types.ObjectId | string;
      orderId: Types.ObjectId | string;
      phone: string;
      amountPoisha: number;
    },
  ): Promise<CouponRedemptionDocument> {
    return this.redemptions.create({ ...input, shopId });
  }
}
