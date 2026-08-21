import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type WishlistItemDocument = HydratedDocument<WishlistItem>;

/**
 * A product a signed-in buyer saved for later. The price at the time of
 * saving is kept so a genuine drop can be detected and announced — and so a
 * later price *rise* never sends a misleading "price dropped" notification.
 */
@Schema({ timestamps: true })
export class WishlistItem {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', required: true, index: true })
  productId: Types.ObjectId;

  /** Effective price (discount included) when it was saved. */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  priceAtAddPoisha: number;

  /** Guards against announcing the same drop twice. */
  @Prop()
  lastNotifiedPricePoisha?: number;
}

export const WishlistSchema = SchemaFactory.createForClass(WishlistItem);

WishlistSchema.index({ shopId: 1, customerId: 1, productId: 1 }, { unique: true });
