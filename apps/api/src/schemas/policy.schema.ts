import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type PolicyDocument = HydratedDocument<Policy>;

/**
 * One freeform policy entry (delivery terms, advance payment rules, service
 * scope, …). One document per entry so Week 4 can chunk them one-to-one.
 */
@Schema({ timestamps: true })
export class Policy {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  /** e.g. "Delivery", "Advance payment", "Service warranty scope" */
  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ required: true, trim: true })
  body: string;
}

export const PolicySchema = SchemaFactory.createForClass(Policy);
