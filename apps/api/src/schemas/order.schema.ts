import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type OrderDocument = HydratedDocument<Order>;

export const ORDER_STATUSES = [
  'pending',
  'shipped',
  'delivered',
  'returned',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Terminal states — stock has been restored, no further transitions. */
export const TERMINAL_STATUSES: OrderStatus[] = ['returned', 'cancelled'];

export const ORDER_CHANNELS = ['courier', 'pickup'] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

/**
 * Minimal order tracking (Phase 2): enough to power daily cash numbers, COD
 * pending, and the sales report. Item prices are SNAPSHOTS taken at order
 * time (active discount already applied) so later price edits and campaign
 * expiry never rewrite history.
 */
@Schema({ timestamps: true })
export class Order {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  buyerName: string;

  @Prop({ required: true, trim: true })
  buyerPhone: string;

  @Prop({ trim: true })
  address?: string;

  @Prop({ type: String, required: true, enum: ORDER_CHANNELS, default: 'courier' })
  channel: OrderChannel;

  @Prop({
    type: [
      raw({
        productId: { type: SchemaTypes.ObjectId, ref: 'Product', required: true },
        name: { type: String, required: true },
        condition: { type: String, required: true },
        unitPricePoisha: {
          type: Number,
          required: true,
          min: 0,
          validate: Number.isInteger,
        },
        qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
      }),
    ],
    required: true,
  })
  items: Array<{
    productId: Types.ObjectId;
    name: string;
    condition: string;
    unitPricePoisha: number;
    qty: number;
  }>;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  subtotalPoisha: number;

  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  courierPoisha: number;

  /** Advance already paid (e.g. bKash) — subtracted from COD due. */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  advancePoisha: number;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  codDuePoisha: number;

  @Prop({ type: String, required: true, enum: ORDER_STATUSES, default: 'pending' })
  status: OrderStatus;

  /** Courier consignment id / any tracking note. */
  @Prop({ trim: true })
  trackingNote?: string;

  @Prop()
  deliveredAt?: Date;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ shopId: 1, status: 1 });
OrderSchema.index({ shopId: 1, createdAt: -1 });
