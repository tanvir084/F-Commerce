import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type PushSubscriptionDocument = HydratedDocument<PushSubscriptionRecord>;

/**
 * A browser push subscription, scoped to one shop. Free to send (no SMS
 * cost) and the buyer has to opt in, so it is the cheapest way to bring
 * someone back for a discount or an order update.
 */
@Schema({ timestamps: true, collection: 'pushsubscriptions' })
export class PushSubscriptionRecord {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  /** The browser endpoint is the natural unique id for a subscription. */
  @Prop({ required: true, trim: true })
  endpoint: string;

  @Prop(
    raw({
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    }),
  )
  keys: { p256dh: string; auth: string };

  /** Set when the buyer is known, so order updates can reach the right one. */
  @Prop({ trim: true })
  phone?: string;

  /** Cleared subscriptions are deleted, not kept — they can never be revived. */
  @Prop()
  lastSentAt?: Date;
}

export const PushSubscriptionSchema =
  SchemaFactory.createForClass(PushSubscriptionRecord);

PushSubscriptionSchema.index({ shopId: 1, endpoint: 1 }, { unique: true });
PushSubscriptionSchema.index({ shopId: 1, phone: 1 });
