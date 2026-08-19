import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type UnansweredQuestionDocument = HydratedDocument<UnansweredQuestion>;

/**
 * A buyer question the assistant could not ground in any product — the
 * sales report surfaces the most frequent ones as a sourcing signal.
 */
@Schema({ timestamps: true })
export class UnansweredQuestion {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  question: string;
}

export const UnansweredQuestionSchema =
  SchemaFactory.createForClass(UnansweredQuestion);
