import { randomBytes } from 'node:crypto';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type UsedUnitDocument = HydratedDocument<UsedUnit>;

export const UNIT_GRADES = ['A', 'B', 'C'] as const;
export type UnitGrade = (typeof UNIT_GRADES)[number];

/** 9-char URL-safe token, e.g. "kX3n9_aQ2" — hard to guess, easy to print as QR. */
function generatePublicSlug(): string {
  return randomBytes(7).toString('base64url').slice(0, 9);
}

/**
 * One physical pre-owned unit of a Product. The public verification page
 * (Week 3) lives at /v/[publicSlug].
 */
@Schema({ timestamps: true })
export class UsedUnit {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', required: true, index: true })
  productId: Types.ObjectId;

  /** Denormalized for direct tenant filtering and the verification page. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ required: true, min: 0, max: 100, validate: Number.isInteger })
  healthPercent: number;

  @Prop({ type: String, required: true, enum: UNIT_GRADES })
  grade: UnitGrade;

  @Prop({ trim: true })
  testNotes?: string;

  /** Warranty period comes from the parent Product's warrantyMonths. */
  @Prop()
  warrantyStart?: Date;

  @Prop({ unique: true, default: generatePublicSlug })
  publicSlug: string;

  /** Soft delete: non-null means hidden from every normal query. */
  @Prop({ type: Date, default: null })
  deletedAt: Date | null;
}

export const UsedUnitSchema = SchemaFactory.createForClass(UsedUnit);
