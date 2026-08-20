import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type BlockedBuyerDocument = HydratedDocument<BlockedBuyer>;

/**
 * A phone number this shop refuses orders from. Per shop (never global) —
 * one seller's bad experience is not another's. Used by the public order
 * endpoint and surfaced next to fraud signals in the dashboard.
 */
@Schema({ timestamps: true })
export class BlockedBuyer {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  /** Normalized BD number, e.g. 01711123456. */
  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ trim: true })
  reason?: string;

  /** Buyer name at the time of blocking — for the settings list. */
  @Prop({ trim: true })
  buyerName?: string;
}

export const BlockedBuyerSchema = SchemaFactory.createForClass(BlockedBuyer);

BlockedBuyerSchema.index({ shopId: 1, phone: 1 }, { unique: true });
