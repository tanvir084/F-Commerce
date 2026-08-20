import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, UpdateQuery } from 'mongoose';
import { Order, OrderDocument, OrderStatus } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class OrderRepository {
  constructor(
    @InjectModel(Order.name) private readonly model: Model<Order>,
  ) {}

  create(shopId: ShopId, data: Omit<Order, 'shopId'>): Promise<OrderDocument> {
    return this.model.create({ ...data, shopId });
  }

  findById(shopId: ShopId, orderId: ShopId): Promise<OrderDocument | null> {
    return this.model.findOne({ _id: orderId, shopId }).exec();
  }

  findAll(
    shopId: ShopId,
    status?: OrderStatus,
    limit = 100,
  ): Promise<OrderDocument[]> {
    return this.model
      .find({ shopId, ...(status ? { status } : {}) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }

  /** Recent orders from one phone (newest first). */
  findByPhone(shopId: ShopId, phone: string, limit = 20): Promise<OrderDocument[]> {
    return this.model
      .find({ shopId, buyerPhone: phone })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }

  /** Lean phone+status rows for fraud signals (optionally one phone). */
  phoneHistory(
    shopId: ShopId,
    phone?: string,
  ): Promise<Array<{ buyerPhone: string; status: OrderStatus }>> {
    return this.model
      .find({ shopId, ...(phone ? { buyerPhone: phone } : {}) })
      .select('buyerPhone status')
      .lean()
      .exec() as Promise<Array<{ buyerPhone: string; status: OrderStatus }>>;
  }

  /** Orders created since a date — the analytics window. */
  findSince(shopId: ShopId, since: Date, limit = 2000): Promise<OrderDocument[]> {
    return this.model
      .find({ shopId, createdAt: { $gte: since } })
      .sort({ createdAt: 1 })
      .limit(limit)
      .exec();
  }

  updateById(
    shopId: ShopId,
    orderId: ShopId,
    update: UpdateQuery<Order>,
  ): Promise<OrderDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: orderId, shopId }, update, {
        new: true,
        runValidators: true,
      })
      .exec();
  }
}
