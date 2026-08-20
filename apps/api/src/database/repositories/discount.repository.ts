import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { DiscountCampaign, DiscountCampaignDocument } from '../../schemas';
import { ShopId } from './shop.repository';

export type DiscountInput = Pick<
  DiscountCampaign,
  'name' | 'type' | 'value' | 'categories' | 'startsAt' | 'endsAt' | 'active'
> & {
  productIds: ShopId[];
  bannerText?: string;
  bannerImage?: string;
  showCountdown?: boolean;
};

@Injectable()
export class DiscountRepository {
  constructor(
    @InjectModel(DiscountCampaign.name)
    private readonly model: Model<DiscountCampaign>,
  ) {}

  create(shopId: ShopId, input: DiscountInput): Promise<DiscountCampaignDocument> {
    return this.model.create({ ...input, shopId });
  }

  findAll(shopId: ShopId): Promise<DiscountCampaignDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: -1 }).exec();
  }

  findById(shopId: ShopId, id: ShopId): Promise<DiscountCampaignDocument | null> {
    return this.model.findOne({ _id: id, shopId }).exec();
  }

  /** Campaigns currently in force for a shop. */
  /**
   * Soonest-ending first: pricing takes the best discount regardless of
   * order, but the storefront shows ONE banner — and the campaign about to
   * expire is the urgent one worth showing.
   */
  findActive(shopId: ShopId, now = new Date()): Promise<DiscountCampaignDocument[]> {
    return this.model
      .find({ shopId, active: true, startsAt: { $lte: now }, endsAt: { $gte: now } })
      .sort({ endsAt: 1 })
      .exec();
  }

  updateById(
    shopId: ShopId,
    id: ShopId,
    patch: Partial<DiscountInput>,
  ): Promise<DiscountCampaignDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: id, shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  deleteById(shopId: ShopId, id: ShopId): Promise<DiscountCampaignDocument | null> {
    return this.model.findOneAndDelete({ _id: id, shopId }).exec();
  }
}
