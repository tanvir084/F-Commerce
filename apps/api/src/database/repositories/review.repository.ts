import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Review, ReviewDocument } from '../../schemas';
import { ShopId } from './shop.repository';

export interface ProductRating {
  productId: string;
  average: number;
  count: number;
}

@Injectable()
export class ReviewRepository {
  constructor(
    @InjectModel(Review.name) private readonly model: Model<Review>,
  ) {}

  create(
    shopId: ShopId,
    input: Omit<Review, 'shopId' | 'hidden'>,
  ): Promise<ReviewDocument> {
    return this.model.create({ ...input, shopId, hidden: false });
  }

  findByProduct(shopId: ShopId, productId: ShopId): Promise<ReviewDocument[]> {
    return this.model
      .find({ shopId, productId, hidden: false })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
  }

  findOneByPhone(
    shopId: ShopId,
    productId: ShopId,
    phone: string,
  ): Promise<ReviewDocument | null> {
    return this.model.findOne({ shopId, productId, phone }).exec();
  }

  /** All reviews for the seller's moderation view, hidden ones included. */
  findAll(shopId: ShopId): Promise<ReviewDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: -1 }).limit(200).exec();
  }

  setHidden(
    shopId: ShopId,
    id: ShopId,
    hidden: boolean,
  ): Promise<ReviewDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: id, shopId }, { $set: { hidden } }, { new: true })
      .exec();
  }

  /** Averages for a whole catalogue in one query — for the storefront grid. */
  async ratings(shopId: ShopId): Promise<Map<string, ProductRating>> {
    const rows = await this.model.aggregate<{
      _id: Types.ObjectId;
      average: number;
      count: number;
    }>([
      { $match: { shopId: new Types.ObjectId(String(shopId)), hidden: false } },
      {
        $group: {
          _id: '$productId',
          average: { $avg: '$rating' },
          count: { $sum: 1 },
        },
      },
    ]);

    return new Map(
      rows.map((r) => [
        r._id.toString(),
        {
          productId: r._id.toString(),
          average: Math.round(r.average * 10) / 10,
          count: r.count,
        },
      ]),
    );
  }
}
