import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { WARRANTY_UNITS, WarrantyUnit } from './used-unit.schema';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type ProductDocument = HydratedDocument<Product>;

export const PRODUCT_CONDITIONS = ['new', 'pre-owned'] as const;
export type ProductCondition = (typeof PRODUCT_CONDITIONS)[number];

@Schema({ timestamps: true })
export class Product {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  /** e.g. "router", "mini-pc", "ssd", "ram", "cpu", "motherboard", "combo" */
  @Prop({ required: true, trim: true, lowercase: true })
  category: string;

  @Prop({ type: String, required: true, enum: PRODUCT_CONDITIONS })
  condition: ProductCondition;

  /** Integer poisha (1 ৳ = 100 poisha) — never floats. */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  pricePoisha: number;

  @Prop({ required: true, min: 0, default: 0, validate: Number.isInteger })
  stock: number;

  /**
   * What the shop PAID for the unit, in integer poisha. Never shown to
   * buyers — it exists so the reports can show profit rather than revenue.
   * 0 means "not recorded", which the reports treat as unknown, not as free.
   */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  buyPricePoisha: number;

  /**
   * Warranty NUMBER. The field name is historical — `warrantyUnit` decides
   * whether it means days, months or years. API views expose the pair as
   * `warranty: { value, unit }`.
   */
  @Prop({ min: 0, default: 0, validate: Number.isInteger })
  warrantyMonths: number;

  @Prop({ type: String, required: true, enum: WARRANTY_UNITS, default: 'months' })
  warrantyUnit: WarrantyUnit;

  @Prop({ trim: true })
  warrantyNotes?: string;

  /** Flat discount in poisha when the buyer picks up instead of courier. */
  @Prop({ min: 0, default: 0, validate: Number.isInteger })
  pickupDiscountPoisha: number;

  @Prop({
    type: [
      raw({
        label: { type: String, required: true, trim: true },
        value: { type: String, required: true, trim: true },
      }),
    ],
    default: [],
  })
  specs: Array<{ label: string; value: string }>;

  /** Storage keys of uploaded photos, e.g. "products/<id>/<random>.webp". */
  @Prop({ type: [String], default: [] })
  images: string[];

  /** Soft delete: non-null means hidden from every normal query. */
  @Prop({ type: Date, default: null })
  deletedAt: Date | null;
}

export const ProductSchema = SchemaFactory.createForClass(Product);

ProductSchema.index({ shopId: 1, category: 1 });
ProductSchema.index({ shopId: 1, condition: 1 });
