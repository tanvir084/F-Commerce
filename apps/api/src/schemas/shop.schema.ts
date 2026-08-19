import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes } from 'mongoose';

export type ShopDocument = HydratedDocument<Shop>;

/** URL-safe lowercase slug: "tech-mohol" */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---- storefront theme (Phase 2) -------------------------------------------

export const THEME_PRESETS = ['navy', 'emerald', 'violet', 'minimal'] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];

export const THEME_CARD_STYLES = ['grid', 'list', 'large'] as const;
export type ThemeCardStyle = (typeof THEME_CARD_STYLES)[number];

/** header is always first and products always visible; the rest reorder/toggle. */
export const THEME_SECTION_KEYS = [
  'trust',
  'delivery',
  'categories',
  'products',
] as const;
export type ThemeSectionKey = (typeof THEME_SECTION_KEYS)[number];

/** Accent choices shown as dots in the editor; null = preset default. */
export const THEME_ACCENTS = [
  '#f59e0b',
  '#34d399',
  '#60a5fa',
  '#f472b6',
  '#facc15',
] as const;

export const THEME_LANGS = ['bn', 'en'] as const;
export type ThemeLang = (typeof THEME_LANGS)[number];

export interface ShopTheme {
  preset: ThemePreset;
  /** Storefront display language — a brand choice, applied for every buyer. */
  lang: ThemeLang;
  accent: string | null;
  cardStyle: ThemeCardStyle;
  cardOptions: {
    warranty: boolean;
    conditionBadge: boolean;
    stockStatus: boolean;
    specsPreview: boolean;
  };
  sections: Array<{ key: ThemeSectionKey; visible: boolean }>;
}

export const DEFAULT_THEME: ShopTheme = {
  preset: 'navy',
  lang: 'bn',
  accent: null,
  cardStyle: 'grid',
  cardOptions: {
    warranty: true,
    conditionBadge: true,
    stockStatus: true,
    specsPreview: false,
  },
  sections: [
    { key: 'trust', visible: true },
    { key: 'delivery', visible: true },
    { key: 'categories', visible: false },
    { key: 'products', visible: true },
  ],
};

@Schema({ timestamps: true })
export class Shop {
  @Prop(
    raw({
      bn: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    }),
  )
  name: { bn: string; en: string };

  /** Public storefront lives at /s/[slug] (Week 3). */
  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: SLUG_PATTERN,
  })
  slug: string;

  @Prop({ required: true, trim: true })
  contactPhone: string;

  /** Freeform address of the physical pickup point, if any. */
  @Prop({ trim: true })
  pickupPoint?: string;

  @Prop(
    raw({
      // Integer poisha (1 ৳ = 100 poisha) — never floats. Defaults to 0 at
      // signup; the seller sets real fees from the dashboard.
      insideDhakaPoisha: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
        validate: Number.isInteger,
      },
      outsideDhakaPoisha: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
        validate: Number.isInteger,
      },
    }),
  )
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };

  /** Freeform description, e.g. "৳200 off on pickup for SSDs". */
  @Prop({ trim: true })
  pickupDiscountRules?: string;

  /**
   * Per-shop tone rules for the inbox assistant, e.g. "আমরা শব্দ ব্যবহার
   * করবে না". Appended to the grounding prompt; cannot override grounding.
   */
  @Prop({ trim: true })
  answerStyle?: string;

  /**
   * Storefront theme config. Stored loosely (Mixed) — shape is enforced by
   * the ThemeDto on write and normalized on read; absent = DEFAULT_THEME.
   */
  @Prop({ type: SchemaTypes.Mixed, default: null })
  theme?: ShopTheme | null;
}

export const ShopSchema = SchemaFactory.createForClass(Shop);
