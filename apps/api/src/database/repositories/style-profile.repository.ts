import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { StyleProfile, StyleProfileDocument } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class StyleProfileRepository {
  constructor(
    @InjectModel(StyleProfile.name)
    private readonly model: Model<StyleProfile>,
  ) {}

  findByShop(shopId: ShopId): Promise<StyleProfileDocument | null> {
    return this.model.findOne({ shopId }).exec();
  }

  /** One profile per shop — created on first save. */
  upsert(
    shopId: ShopId,
    data: Partial<Omit<StyleProfile, 'shopId'>>,
  ): Promise<StyleProfileDocument> {
    return this.model
      .findOneAndUpdate(
        { shopId },
        { $set: data },
        { new: true, upsert: true, runValidators: true },
      )
      .exec();
  }
}
