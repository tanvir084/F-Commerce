import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { SHOP_PLANS, ShopPlan } from './shop.schema';

export type SubscriptionPaymentDocument = HydratedDocument<SubscriptionPayment>;

export const PAYMENT_METHODS = ['bkash', 'nagad', 'bank', 'cash'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Manual subscription payment: the seller pays by bKash/Nagad and submits the
 * transaction id; the platform admin approves it, which extends the plan.
 * A gateway can later create the same record automatically.
 */
@Schema({ timestamps: true })
export class SubscriptionPayment {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: SHOP_PLANS })
  plan: ShopPlan;

  @Prop({ required: true, min: 1, max: 24, validate: Number.isInteger })
  months: number;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  amountPoisha: number;

  @Prop({ type: String, required: true, enum: PAYMENT_METHODS })
  method: PaymentMethod;

  /** bKash/Nagad transaction id as printed in the seller's SMS. */
  @Prop({ required: true, trim: true })
  trxId: string;

  @Prop({ trim: true })
  senderPhone?: string;

  @Prop({ type: String, required: true, enum: PAYMENT_STATUSES, default: 'pending' })
  status: PaymentStatus;

  /** Admin note on rejection, shown back to the seller. */
  @Prop({ trim: true })
  reviewNote?: string;

  @Prop()
  reviewedAt?: Date;
}

export const SubscriptionPaymentSchema =
  SchemaFactory.createForClass(SubscriptionPayment);

// One trxId can only ever be claimed once.
SubscriptionPaymentSchema.index({ trxId: 1 }, { unique: true });
SubscriptionPaymentSchema.index({ status: 1, createdAt: -1 });
