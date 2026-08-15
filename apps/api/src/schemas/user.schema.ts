import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

/** One seller account owning one Shop (no roles/teams in Week 1). */
@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true })
  shopId: Types.ObjectId;
}

export const UserSchema = SchemaFactory.createForClass(User);
