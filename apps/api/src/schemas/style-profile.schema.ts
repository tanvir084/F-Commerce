import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type StyleProfileDocument = HydratedDocument<StyleProfile>;

/** Per-shop copy rules for the listing generator (Week 7). One per shop. */
@Schema({ timestamps: true })
export class StyleProfile {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, unique: true })
  shopId: Types.ObjectId;

  /** Freeform voice description. */
  @Prop({ trim: true })
  voice?: string;

  @Prop({ type: [String], default: [] })
  forbiddenWords: string[];

  /** Terms that must stay in English. */
  @Prop({ type: [String], default: [] })
  englishTerms: string[];

  /** Rendered verbatim at the end of every post. */
  @Prop({ trim: true })
  footerTemplate?: string;

  @Prop({ trim: true })
  hashtagRules?: string;

  /** Disclosure rules for pre-owned items. */
  @Prop({ trim: true })
  usedDisclosure?: string;

  @Prop({
    type: [
      raw({
        category: { type: String, required: true, trim: true, lowercase: true },
        style: { type: String, required: true, trim: true },
      }),
    ],
    default: [],
  })
  hookStyles: Array<{ category: string; style: string }>;
}

export const StyleProfileSchema = SchemaFactory.createForClass(StyleProfile);
