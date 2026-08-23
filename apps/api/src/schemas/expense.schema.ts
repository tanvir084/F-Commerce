import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type ExpenseDocument = HydratedDocument<Expense>;

/**
 * The costs an F-commerce shop actually carries. Buy price is already on the
 * product, so these are everything else — the spend that makes the difference
 * between revenue and money kept.
 */
export const EXPENSE_CATEGORIES = [
  'courier', // courier bills and return fees
  'packaging', // boxes, tape, bubble wrap
  'advertising', // Facebook boosting, page promotion
  'rent',
  'salary',
  'utilities',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

@Schema({ timestamps: true })
export class Expense {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: EXPENSE_CATEGORIES })
  category: ExpenseCategory;

  /** Integer poisha, like every other amount in the system. */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  amountPoisha: number;

  /** What it was for — "Steadfast October bill", "500 poly bags". */
  @Prop({ required: true, trim: true })
  note: string;

  /**
   * When the money was spent. Separate from createdAt so a seller entering
   * last week's bills sees them land in the right month — the same reason
   * orders carry placedAt.
   */
  @Prop({ type: Date, required: true, default: () => new Date(), index: true })
  spentAt: Date;
}

export const ExpenseSchema = SchemaFactory.createForClass(Expense);

ExpenseSchema.index({ shopId: 1, spentAt: -1 });
