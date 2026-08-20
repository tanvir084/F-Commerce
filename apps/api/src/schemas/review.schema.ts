import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type ReviewDocument = HydratedDocument<Review>;

/**
 * A product review that can only be written by a phone number which actually
 * ordered that product from this shop. That constraint is the whole point:
 * on a platform whose selling point is trust, a review anyone can fake is
 * worth less than no review at all.
 */
@Schema({ timestamps: true })
export class Review {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', required: true, index: true })
  productId: Types.ObjectId;

  /** The order that entitles this review — the proof of purchase. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Order', required: true })
  orderId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ required: true, trim: true })
  buyerName: string;

  @Prop({ required: true, min: 1, max: 5, validate: Number.isInteger })
  rating: number;

  @Prop({ trim: true })
  text?: string;

  /**
   * Sellers may HIDE a review but never edit or invent one. Hidden reviews
   * still count in nothing — they simply stop being shown.
   */
  @Prop({ default: false })
  hidden: boolean;
}

export const ReviewSchema = SchemaFactory.createForClass(Review);

// One review per buyer per product.
ReviewSchema.index({ shopId: 1, productId: 1, phone: 1 }, { unique: true });
