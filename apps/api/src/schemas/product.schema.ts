import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { WARRANTY_UNITS, WarrantyUnit } from './used-unit.schema';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type ProductDocument = HydratedDocument<Product>;

export const PRODUCT_CONDITIONS = ['new', 'pre-owned'] as const;
export type ProductCondition = (typeof PRODUCT_CONDITIONS)[number];

export interface ProductOption {
  name: string;
  values: string[];
}

export interface ProductVariant {
  /** Mongo sub-document id — what an order line references. */
  _id?: Types.ObjectId;
  /** Positionally matches Product.options. */
  values: string[];
  pricePoisha: number;
  stock: number;
  buyPricePoisha: number;
}

/** Mongoose runs validators on null too, and null is a valid "unset" here. */
function isNullableInteger(value: number | null): boolean {
  return value === null || Number.isInteger(value);
}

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
  /**
   * With variants, this is DERIVED: the cheapest variant's price ("from ৳X").
   * Without variants it is the product's own price. Kept on the product so
   * every existing query — sorting, discounts, price-drop alerts, chunks —
   * keeps working whether or not a product has variants.
   */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  pricePoisha: number;

  /** With variants, DERIVED: the sum of variant stock. */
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

  /**
   * Per-product pickup discount in poisha, overriding the shop default.
   * null = follow the shop; 0 = this product gets no pickup discount.
   */
  @Prop({ type: Number, min: 0, default: null, validate: isNullableInteger })
  pickupDiscountPoisha: number | null;

  /**
   * Sell it while it is out of stock. A shop that imports on demand, or
   * restocks in batches, otherwise turns away a buyer who was ready to pay —
   * the "notify me" list captures interest, a pre-order captures the sale.
   *
   * `expectedAt` is what the buyer is promised; `advancePoisha` is what they
   * must commit (0 = none). Off by default: overselling by accident is worse
   * than missing the feature.
   */
  @Prop({ default: false })
  preOrderEnabled: boolean;

  /**
   * "Sold out for today" — unavailable until this instant, then back on its
   * own. Stock counts down and stays down; a kitchen that cooked forty
   * portions has none at 9pm and forty again tomorrow, and asking a seller
   * to re-enter the number every morning guarantees a stale catalogue.
   *
   * Set to the shop's next local midnight, not the server's.
   */
  @Prop({ type: Date, default: null })
  soldOutUntil: Date | null;

  @Prop({ type: Date, default: null })
  preOrderExpectedAt: Date | null;

  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  preOrderAdvancePoisha: number;

  /**
   * Option axes, e.g. [{ name: 'RAM', values: ['4 GB', '8 GB'] }]. At most
   * two (RAM × Color is already a big grid for a phone screen). Empty for a
   * product sold as a single thing — the overwhelming majority.
   */
  @Prop({
    type: [
      raw({
        name: { type: String, required: true, trim: true },
        values: { type: [String], required: true },
      }),
    ],
    default: [],
    _id: false,
  })
  options: ProductOption[];

  /**
   * One row per sellable combination. `values` lines up positionally with
   * `options`, so ['8 GB'] under [{name:'RAM'}] means the 8 GB variant.
   * Each carries its own price, stock and buy price; warranty and pickup
   * discount always come from the parent product.
   */
  @Prop({
    type: [
      raw({
        values: { type: [String], required: true },
        pricePoisha: { type: Number, required: true, min: 0, validate: Number.isInteger },
        stock: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
        buyPricePoisha: { type: Number, default: 0, min: 0, validate: Number.isInteger },
      }),
    ],
    default: [],
  })
  variants: ProductVariant[];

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
