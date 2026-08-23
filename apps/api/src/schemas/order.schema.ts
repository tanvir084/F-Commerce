import { randomBytes } from 'node:crypto';
import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type OrderDocument = HydratedDocument<Order>;

/** 12-char URL-safe token — long enough that guessing is pointless. */
export function generateTrackToken(): string {
  return randomBytes(9).toString('base64url');
}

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

export interface OrderVerification {
  /** Combined local + external risk at the moment of the request. */
  risk: 'new' | 'good' | 'watch' | 'high';
  /** Why the shield fired — shown to the seller, never to the buyer. */
  reasons: string[];
  otpRequired: boolean;
  otpVerifiedAt: Date | null;
  advanceRequiredPoisha: number;
  advanceClaim: {
    method: string;
    trxId: string;
    claimedAt: Date;
    verifiedAt: Date | null;
    duplicate: boolean;
  } | null;
}

/** Where an order came from: typed in by the seller, or placed by a buyer. */
export const ORDER_SOURCES = ['dashboard', 'storefront'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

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

  /** Street-level detail (house, road, landmark). */
  @Prop({ trim: true })
  address?: string;

  /**
   * Structured place. District is validated against the 64-district list and
   * is what per-district delivery analytics and the Dhaka fee tier key on;
   * thana/upazila is free text. Older orders have only `address`.
   */
  @Prop({ trim: true })
  district?: string;

  @Prop({ trim: true })
  thana?: string;

  @Prop({ type: String, required: true, enum: ORDER_CHANNELS, default: 'courier' })
  channel: OrderChannel;

  /**
   * Which courier carried the parcel — set automatically by an API booking,
   * or by the seller on a manual hand-over. Per-courier success rates need it
   * on every shipped order, not only the API-booked ones.
   */
  @Prop({ trim: true })
  courier?: string;

  @Prop({
    type: [
      raw({
        productId: { type: SchemaTypes.ObjectId, ref: 'Product', required: true },
        name: { type: String, required: true },
        // Which variant was bought, and how it read at the time. The label is
        // a snapshot: renaming "8 GB" later must not rewrite past orders.
        variantId: { type: SchemaTypes.ObjectId, default: null },
        variantLabel: { type: String, default: '' },
        // Bought while out of stock. The seller must not try to ship it yet,
        // and the date is a snapshot of what the buyer was promised.
        preOrder: { type: Boolean, default: false },
        preOrderExpectedAt: { type: Date, default: null },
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
    variantId: Types.ObjectId | null;
    variantLabel: string;
    preOrder: boolean;
    preOrderExpectedAt: Date | null;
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
  @Prop({ type: String, enum: ORDER_SOURCES, default: 'dashboard' })
  source: OrderSource;

  /**
   * Whether stock has been decremented for this order. Storefront requests
   * don't touch stock until the seller confirms; terminal transitions only
   * restore stock when this is true.
   */
  @Prop({ default: true })
  stockApplied: boolean;

  /**
   * When the sale actually happened. Same as createdAt for storefront orders,
   * but a seller entering yesterday's Messenger sale can backdate it so the
   * reports put the money on the right day.
   */
  // Indexed via the compound { shopId, placedAt } below.
  @Prop({ type: Date, required: true, default: () => new Date() })
  placedAt: Date;

  /** Free-form note from the seller, e.g. "advance 500 bKash trxID ...". */
  @Prop({ trim: true })
  note?: string;

  /**
   * RTO-shield verification for a storefront request. null = the shield did
   * not apply (normal buyer). The seller is never blocked by this — it is
   * the signal they use to decide whether to call before booking.
   */
  @Prop({
    type: raw({
      risk: { type: String, required: true },
      reasons: { type: [String], default: [] },
      otpRequired: { type: Boolean, default: false },
      otpVerifiedAt: { type: Date, default: null },
      advanceRequiredPoisha: { type: Number, default: 0 },
      advanceClaim: {
        type: raw({
          method: { type: String, required: true },
          trxId: { type: String, required: true, trim: true },
          claimedAt: { type: Date, required: true },
          /** Set when the seller confirms the money actually arrived. */
          verifiedAt: { type: Date, default: null },
          /**
           * This transaction id was already claimed on another order. Stored
           * rather than recomputed per page: the clash may be with an order
           * outside the current filter or beyond the fetched window.
           */
          duplicate: { type: Boolean, default: false },
        }),
        default: null,
        _id: false,
      },
    }),
    default: null,
    _id: false,
  })
  verification: OrderVerification | null;

  /**
   * Unguessable token for the public tracking page. Guests are ~90% of
   * checkouts and get nothing after the confirmation screen without it.
   */
  @Prop({ unique: true, sparse: true, default: generateTrackToken })
  trackToken: string;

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

  /**
   * COD settlement. Delivered is NOT paid: the courier collected the cash
   * from the buyer and holds it until the next settlement cycle, minus its
   * own fee. Without this the reports count money the shop has not received
   * and a short or late payout goes unnoticed.
   *
   * null = still owed. `amountPoisha` is what actually landed, which is
   * normally codDue minus the courier's charge.
   */
  @Prop({
    type: raw({
      receivedAt: { type: Date, required: true },
      amountPoisha: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isInteger,
      },
      note: { type: String, trim: true, default: '' },
    }),
    default: null,
    _id: false,
  })
  codPayout: { receivedAt: Date; amountPoisha: number; note: string } | null;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ shopId: 1, status: 1 });
OrderSchema.index({ shopId: 1, createdAt: -1 });
OrderSchema.index({ shopId: 1, placedAt: -1 });
