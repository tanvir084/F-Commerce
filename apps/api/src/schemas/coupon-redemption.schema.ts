import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CouponRedemptionDocument = HydratedDocument<CouponRedemption>;

/** One use of a coupon — the audit trail behind usage limits. */
@Schema({ timestamps: true })
export class CouponRedemption {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Coupon', required: true, index: true })
  couponId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Order', required: true })
  orderId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  amountPoisha: number;
}

export const CouponRedemptionSchema =
  SchemaFactory.createForClass(CouponRedemption);

CouponRedemptionSchema.index({ shopId: 1, couponId: 1, phone: 1 });
