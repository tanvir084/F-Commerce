import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type DiscountCampaignDocument = HydratedDocument<DiscountCampaign>;

export const DISCOUNT_TYPES = ['percent', 'flat'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

/**
 * A scheduled %/৳ discount. Scope: listed categories OR products; both empty
 * = storewide. Sale prices are computed at read time (never written onto the
 * product), so campaigns start and expire without any data migration.
 */
@Schema({ timestamps: true })
export class DiscountCampaign {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true, enum: DISCOUNT_TYPES })
  type: DiscountType;

  /** percent: 1–90 · flat: integer poisha off. */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  value: number;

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

  /** Shown as a strip on the storefront while the campaign runs. */
  @Prop({ trim: true })
  bannerText?: string;

  /** Show a live countdown to endsAt on the storefront (flash sales). */
  @Prop({ default: false })
  showCountdown: boolean;

  /** Optional promo image (storage key) shown with the banner text. */
  @Prop({ trim: true })
  bannerImage?: string;
}

export const DiscountCampaignSchema =
  SchemaFactory.createForClass(DiscountCampaign);
