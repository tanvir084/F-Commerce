import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ShopDocument = HydratedDocument<Shop>;

/** URL-safe lowercase slug: "tech-mohol" */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@Schema({ timestamps: true })
export class Shop {
  @Prop(
    raw({
      bn: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    }),
  )
  name: { bn: string; en: string };

  /** Public storefront lives at /s/[slug] (Week 3). */
  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: SLUG_PATTERN,
  })
  slug: string;

  @Prop({ required: true, trim: true })
  contactPhone: string;

  /** Freeform address of the physical pickup point, if any. */
  @Prop({ trim: true })
  pickupPoint?: string;

  @Prop(
    raw({
      // Integer poisha (1 ৳ = 100 poisha) — never floats. Defaults to 0 at
      // signup; the seller sets real fees from the dashboard.
      insideDhakaPoisha: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
        validate: Number.isInteger,
      },
      outsideDhakaPoisha: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
        validate: Number.isInteger,
      },
    }),
  )
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };

  /** Freeform description, e.g. "৳200 off on pickup for SSDs". */
  @Prop({ trim: true })
  pickupDiscountRules?: string;

  /**
   * Per-shop tone rules for the inbox assistant, e.g. "আমরা শব্দ ব্যবহার
   * করবে না". Appended to the grounding prompt; cannot override grounding.
   */
  @Prop({ trim: true })
  answerStyle?: string;
}

export const ShopSchema = SchemaFactory.createForClass(Shop);
