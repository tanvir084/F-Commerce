import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type OrderDocument = HydratedDocument<Order>;

export const ORDER_STATUSES = [
  'requested',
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
        // Cost at the moment of sale, so later price changes never rewrite
        // historic margins. 0 = the shop had not recorded a buy price.
        buyPricePoisha: { type: Number, default: 0, min: 0 },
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
    buyPricePoisha: number;
    qty: number;
  }>;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  subtotalPoisha: number;

  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  courierPoisha: number;

  /** Coupon applied at checkout, snapshotted like the prices. */
  @Prop({ trim: true, uppercase: true })
  couponCode?: string;

  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  couponDiscountPoisha: number;

  /** Advance already paid (e.g. bKash) — subtracted from COD due. */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  advancePoisha: number;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  codDuePoisha: number;

  @Prop({ type: String, required: true, enum: ORDER_STATUSES, default: 'pending' })
  status: OrderStatus;

  /** Where the order came from: seller dashboard or the public storefront. */
  @Prop({ type: String, enum: ['dashboard', 'storefront'], default: 'dashboard' })
  source: 'dashboard' | 'storefront';

  /**
   * Whether stock has been decremented for this order. Storefront requests
   * don't touch stock until the seller confirms; terminal transitions only
   * restore stock when this is true.
   */
  @Prop({ default: true })
  stockApplied: boolean;

  /** Courier consignment id / any tracking note. */
  @Prop({ trim: true })
  trackingNote?: string;

  /** Set when the parcel is booked through a courier API (e.g. Steadfast). */
  @Prop({
    type: raw({
      provider: { type: String, required: true },
      consignmentId: { type: String, required: true },
      trackingCode: { type: String, required: true },
      trackingUrl: { type: String, required: true },
      bookedAt: { type: Date, required: true },
    }),
    default: null,
    _id: false,
  })
  courierBooking: {
    provider: string;
    consignmentId: string;
    trackingCode: string;
    trackingUrl: string;
    bookedAt: Date;
  } | null;

  @Prop()
  deliveredAt?: Date;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ shopId: 1, status: 1 });
OrderSchema.index({ shopId: 1, createdAt: -1 });
