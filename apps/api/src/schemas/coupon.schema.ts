import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CouponDocument = HydratedDocument<Coupon>;

export const COUPON_TYPES = ['percent', 'flat'] as const;
export type CouponType = (typeof COUPON_TYPES)[number];

/**
 * A code the buyer types at checkout. Distinct from DiscountCampaign, which
 * applies automatically to everyone: a coupon is targeted (a returning buyer,
 * a Facebook post, an apology) and is usage-limited.
 */
@Schema({ timestamps: true })
export class Coupon {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  /** Stored uppercase; buyers may type it in any case. */
  @Prop({ required: true, trim: true, uppercase: true })
  code: string;

  @Prop({ type: String, required: true, enum: COUPON_TYPES })
  type: CouponType;

  /** percent → 1-90; flat → integer poisha. */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  value: number;

  /** Order must reach this subtotal to qualify. */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  minOrderPoisha: number;

  /** Ceiling for percent coupons; 0 = uncapped. */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  maxDiscountPoisha: number;

  /** Both empty = the whole catalogue. */
  @Prop({ type: [String], default: [] })
  categories: string[];

  @Prop({ type: [SchemaTypes.ObjectId], ref: 'Product', default: [] })
  productIds: Types.ObjectId[];

  @Prop({ required: true })
  startsAt: Date;

  @Prop({ required: true })
  endsAt: Date;

  @Prop({ default: true })
  active: boolean;

  /** 0 = unlimited. */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  usageLimit: number;

  @Prop({ default: 1, min: 0, validate: Number.isInteger })
  usageLimitPerPhone: number;

  @Prop({ default: 0, min: 0 })
  usedCount: number;
}

export const CouponSchema = SchemaFactory.createForClass(Coupon);

// One code per shop — the same code may exist at another shop.
CouponSchema.index({ shopId: 1, code: 1 }, { unique: true });
