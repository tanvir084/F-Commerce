import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, UpdateQuery } from 'mongoose';
import {
  generateTrackToken,
  Order,
  OrderDocument,
  OrderSource,
  OrderStatus,
} from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class OrderRepository implements OnModuleInit {
  private readonly logger = new Logger(OrderRepository.name);

  constructor(
    @InjectModel(Order.name) private readonly model: Model<Order>,
  ) {}

  /**
   * Orders written before sale-date backdating existed have no placedAt, and
   * would sort below everything else. Copy createdAt into it once; the filter
   * makes re-runs free.
   */
  async onModuleInit(): Promise<void> {
    try {
      const res = await this.model.updateMany({ placedAt: { $exists: false } }, [
        { $set: { placedAt: '$createdAt' } },
      ]);
      if (res.modifiedCount > 0) {
        this.logger.log(`Backfilled placedAt on ${res.modifiedCount} orders`);
      }
    } catch (err) {
      // A failed backfill must never stop the API from booting; the view
      // layer already falls back to createdAt.
      this.logger.warn(`Could not backfill placedAt: ${(err as Error).message}`);
    }
    await this.backfillTrackTokens();
  }

  /**
   * Orders placed before guest tracking existed have no token, so their
   * buyers could never be given a link. Unlike placedAt this cannot be one
   * update — every token must be different — so it walks them in batches.
   */
  private async backfillTrackTokens(): Promise<void> {
    try {
      let total = 0;
      // Bounded so a huge legacy collection cannot stall startup; whatever
      // is left is picked up on the next boot.
      for (let batch = 0; batch < 20; batch += 1) {
        const missing = await this.model
          .find({ trackToken: { $in: [null, undefined] } })
          .select('_id')
          .limit(500)
          .lean()
          .exec();
        if (missing.length === 0) break;

        await this.model.bulkWrite(
          missing.map((o) => ({
            updateOne: {
              filter: { _id: o._id },
              update: { $set: { trackToken: generateTrackToken() } },
            },
          })),
        );
        total += missing.length;
      }
      if (total > 0) {
        this.logger.log(`Backfilled trackToken on ${total} orders`);
      }
    } catch (err) {
      // Tracking is an extra; the dashboard hides the buttons without it.
      this.logger.warn(`Could not backfill trackToken: ${(err as Error).message}`);
    }
  }

  create(shopId: ShopId, data: Omit<Order, 'shopId'>): Promise<OrderDocument> {
    return this.model.create({ ...data, shopId });
  }

  findById(shopId: ShopId, orderId: ShopId): Promise<OrderDocument | null> {
    return this.model.findOne({ _id: orderId, shopId }).exec();
  }

  findAll(
    shopId: ShopId,
    status?: OrderStatus,
    source?: OrderSource,
    limit = 100,
  ): Promise<OrderDocument[]> {
    return this.model
      .find({
        shopId,
        ...(status ? { status } : {}),
        ...(source ? { source } : {}),
      })
      // Newest sale first — which is not the same as newest row once a
      // seller backdates an order they are catching up on.
      .sort({ placedAt: -1, createdAt: -1 })
      .limit(limit)
      .exec();
  }

  /**
   * Orders that included one product — the candidates a seller picks from
   * when saying which physical unit went out on which sale.
   */
  findByProduct(shopId: ShopId, productId: ShopId, limit = 50): Promise<OrderDocument[]> {
    return this.model
      .find({ shopId, 'items.productId': productId })
      .sort({ placedAt: -1, createdAt: -1 })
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

  /**
   * Other orders in this shop claiming the same transaction id — the reused
   * payment-screenshot scam. Compared case-insensitively because a buyer may
   * retype the id in any case.
   */
  findByAdvanceTrxId(
    shopId: ShopId,
    trxId: string,
    excludeOrderId?: string,
  ): Promise<OrderDocument[]> {
    return this.model
      .find({
        shopId,
        'verification.advanceClaim.trxId': trxId.trim().toUpperCase(),
        ...(excludeOrderId ? { _id: { $ne: excludeOrderId } } : {}),
      })
      .exec();
  }

  /** Advances the buyer says they paid but the seller has not checked yet. */
  findUnverifiedAdvances(shopId: ShopId): Promise<OrderDocument[]> {
    return this.model
      .find({
        shopId,
        'verification.advanceClaim': { $ne: null },
        'verification.advanceClaim.verifiedAt': null,
        status: { $nin: ['cancelled', 'returned'] },
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
  }

  /**
   * Delivered parcels whose cash the courier has not settled yet — the
   * shop's COD receivable. Only courier orders: a pickup buyer paid at the
   * counter, so nobody is holding that money.
   */
  findUnsettledCod(shopId: ShopId, limit = 500): Promise<OrderDocument[]> {
    return this.model
      .find({
        shopId,
        status: 'delivered',
        channel: 'courier',
        codDuePoisha: { $gt: 0 },
        codPayout: null,
      })
      .sort({ deliveredAt: 1 }) // oldest debt first — that is what chases
      .limit(limit)
      .exec();
  }

  findByTrackToken(token: string): Promise<OrderDocument | null> {
    return this.model.findOne({ trackToken: token }).exec();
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

  /** Orders placed since a date — the analytics window. */
  findSince(shopId: ShopId, since: Date, limit = 2000): Promise<OrderDocument[]> {
    return this.model
      .find({ shopId, placedAt: { $gte: since } })
      .sort({ placedAt: 1 })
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
