import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

/**
 * Seller-side account. Buyers are a separate collection entirely (Customer),
 * so the same phone/email can belong to a shop owner here and to customers of
 * several shops without any collision.
 */
export const USER_ROLES = ['owner', 'staff', 'superadmin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true })
  shopId: Types.ObjectId;

  /**
   * owner — the seller who signed up (default)
   * staff — reserved for employee logins
   * superadmin — platform operator; promoted only from SUPER_ADMIN_EMAIL,
   *   never by signing up
   */
  @Prop({ type: String, required: true, enum: USER_ROLES, default: 'owner' })
  role: UserRole;
}

export const UserSchema = SchemaFactory.createForClass(User);
