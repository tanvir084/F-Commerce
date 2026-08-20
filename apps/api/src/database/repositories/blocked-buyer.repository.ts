import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BlockedBuyer, BlockedBuyerDocument } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class BlockedBuyerRepository {
  constructor(
    @InjectModel(BlockedBuyer.name) private readonly model: Model<BlockedBuyer>,
  ) {}

  create(
    shopId: ShopId,
    input: { phone: string; reason?: string; buyerName?: string },
  ): Promise<BlockedBuyerDocument> {
    return this.model.findOneAndUpdate(
      { shopId, phone: input.phone },
      { $set: { ...input, shopId } },
      { new: true, upsert: true, runValidators: true },
    ) as unknown as Promise<BlockedBuyerDocument>;
  }

  findAll(shopId: ShopId): Promise<BlockedBuyerDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: -1 }).limit(500).exec();
  }

  isBlocked(shopId: ShopId, phone: string): Promise<boolean> {
    return this.model
      .exists({ shopId, phone })
      .then((doc) => doc !== null);
  }

  /** Phones blocked in this shop, for tagging a list of orders in one query. */
  async phones(shopId: ShopId): Promise<Set<string>> {
    const rows = await this.model.find({ shopId }).select('phone').lean().exec();
    return new Set(rows.map((r) => (r as { phone: string }).phone));
  }

  deleteById(shopId: ShopId, id: ShopId): Promise<BlockedBuyerDocument | null> {
    return this.model.findOneAndDelete({ _id: id, shopId }).exec();
  }
}
