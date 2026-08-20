import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CustomerDocument = HydratedDocument<Customer>;

/**
 * A buyer account, scoped to ONE shop.
 *
 * Deliberately separate from the seller `User` collection and unique per
 * shop rather than globally: the same person can be a customer of two
 * different shops with no collision, and neither shop can learn that the
 * other one knows this phone number.
 */
@Schema({ timestamps: true })
export class Customer {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  /** Normalized BD number — the identity within this shop. */
  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ lowercase: true, trim: true })
  email?: string;

  /** Optional: a buyer may exist from guest orders with no password yet. */
  @Prop()
  passwordHash?: string;

  /** Remembered for one-tap checkout. */
  @Prop({ trim: true })
  address?: string;

  @Prop()
  lastLoginAt?: Date;
}

export const CustomerSchema = SchemaFactory.createForClass(Customer);

// The rule that makes cross-shop collisions impossible.
CustomerSchema.index({ shopId: 1, phone: 1 }, { unique: true });
