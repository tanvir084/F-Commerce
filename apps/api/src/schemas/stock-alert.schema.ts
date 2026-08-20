import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type StockAlertDocument = HydratedDocument<StockAlert>;

/**
 * "Tell me when it's back." No account needed — a phone number is enough.
 * Doubles as a demand signal: what buyers wanted that the shop did not have.
 */
@Schema({ timestamps: true })
export class StockAlert {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', required: true, index: true })
  productId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ trim: true })
  name?: string;

  /** Set once the seller has told this buyer the item is back. */
  @Prop()
  notifiedAt?: Date;
}

export const StockAlertSchema = SchemaFactory.createForClass(StockAlert);

// Asking twice for the same product is the same request.
StockAlertSchema.index({ shopId: 1, productId: 1, phone: 1 }, { unique: true });
