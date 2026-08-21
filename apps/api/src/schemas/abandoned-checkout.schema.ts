import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type AbandonedCheckoutDocument = HydratedDocument<AbandonedCheckout>;

/**
 * A buyer who filled in the order form but never submitted it.
 *
 * Only captured once they have typed a VALID phone number — that is the point
 * at which they have chosen to share it — and never for a blocked buyer. The
 * seller can then simply call them, which in this market converts far better
 * than any automated email would.
 */
@Schema({ timestamps: true })
export class AbandonedCheckout {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', required: true })
  productId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ trim: true })
  name?: string;

  @Prop({ default: 1, min: 1, validate: Number.isInteger })
  qty: number;

  /** Set automatically when the same phone later orders this product. */
  @Prop()
  recoveredAt?: Date;

  /** Set when the seller has followed up, so the list stays a to-do list. */
  @Prop()
  handledAt?: Date;
}

export const AbandonedCheckoutSchema =
  SchemaFactory.createForClass(AbandonedCheckout);

// Re-opening the same checkout updates the existing row.
AbandonedCheckoutSchema.index(
  { shopId: 1, productId: 1, phone: 1 },
  { unique: true },
);
