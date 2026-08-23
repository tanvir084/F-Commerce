import { randomBytes } from 'node:crypto';
import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type UsedUnitDocument = HydratedDocument<UsedUnit>;

export const UNIT_GRADES = ['A', 'B', 'C'] as const;
export type UnitGrade = (typeof UNIT_GRADES)[number];

export const WARRANTY_UNITS = ['days', 'months', 'years'] as const;
export type WarrantyUnit = (typeof WARRANTY_UNITS)[number];

/** 9-char URL-safe token, e.g. "kX3n9_aQ2" — hard to guess, easy to print as QR. */
function generatePublicSlug(): string {
  return randomBytes(7).toString('base64url').slice(0, 9);
}

/**
 * One physical unit of a Product, identified by a QR sticker. Second-hand
 * units carry a health score and a grade; a brand-new unit usually carries
 * only its serial and warranty start, so both are optional. The public
 * verification page lives at /v/[publicSlug].
 */
@Schema({ timestamps: true })
export class UsedUnit {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', required: true, index: true })
  productId: Types.ObjectId;

  /** Denormalized for direct tenant filtering and the verification page. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  /** Tested condition, 0-100. Left unset for units sold as new. */
  @Prop({ min: 0, max: 100, validate: Number.isInteger })
  healthPercent?: number;

  /** Condition grade. Left unset for units sold as new. */
  @Prop({ type: String, enum: UNIT_GRADES })
  grade?: UnitGrade;

  @Prop({ trim: true })
  testNotes?: string;

  /**
   * Which sale this unit went out on. Gives the QR page provenance — when it
   * was sold, not merely that it was graded — and lets the warranty start
   * itself on delivery instead of relying on the seller to remember a date.
   */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Order', default: null, index: true })
  orderId: Types.ObjectId | null;

  /** Set when the linked order is delivered. */
  @Prop({ type: Date, default: null })
  soldAt: Date | null;

  /**
   * Warranty period comes from the parent Product's warrantyMonths. Set by
   * the seller, or filled in automatically on delivery of a linked order —
   * an unset start is what makes a QR page say "no warranty information",
   * which is worse than useless at the moment a buyer scans it.
   */
  @Prop()
  warrantyStart?: Date;

  /**
   * Per-unit warranty override — e.g. a 10-day warranty on one unit while
   * the product default is 1 month. null/undefined = use the product's
   * warrantyMonths default.
   */
  @Prop({
    type: raw({
      value: { type: Number, required: true, min: 0, validate: Number.isInteger },
      unit: { type: String, required: true, enum: WARRANTY_UNITS },
    }),
    default: null,
    _id: false,
  })
  warrantyOverride: { value: number; unit: WarrantyUnit } | null;

  /**
   * Serial / identification numbers of the physical unit. A combo lists one
   * row per component (CPU, motherboard, RAM…), a single device just one.
   */
  @Prop({
    type: [
      raw({
        label: { type: String, trim: true, default: '' },
        value: { type: String, required: true, trim: true },
      }),
    ],
    default: [],
  })
  serials: Array<{ label: string; value: string }>;

  /** Photos of this exact physical unit (storage keys). */
  @Prop({ type: [String], default: [] })
  images: string[];

  @Prop({ unique: true, default: generatePublicSlug })
  publicSlug: string;

  /** Soft delete: non-null means hidden from every normal query. */
  @Prop({ type: Date, default: null })
  deletedAt: Date | null;
}

export const UsedUnitSchema = SchemaFactory.createForClass(UsedUnit);
