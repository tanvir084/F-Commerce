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
  /** Overlay the shop name on the banner image. */
  showNameOnBanner: boolean;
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
  showNameOnBanner: false,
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

/**
 * Standard warranty-void conditions shown on every verification page.
 * Shops start with these; they can edit the list in Shop settings.
 * undefined = use defaults; [] = seller chose to show none.
 */
export const DEFAULT_WARRANTY_EXCLUSIONS = [
  'Physical damage (ভাঙা, ফাটা, দাগ) থাকলে warranty প্রযোজ্য নয়',
  'পানি বা liquid damage হলে warranty বাতিল হবে',
  'Burn mark বা পোড়া চিহ্ন থাকলে warranty বাতিল হবে',
  'Warranty sticker/seal ছেঁড়া বা তোলা হলে warranty বাতিল হবে',
];

export const SHOP_PLANS = ['free', 'standard', 'pro'] as const;
export type ShopPlan = (typeof SHOP_PLANS)[number];

export const PLAN_STATUSES = ['trial', 'active', 'expired'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/**
 * What each plan allows. AI is the paid boundary because it is the only
 * feature with a real per-use cost; the quota caps that cost per shop.
 */
export const PLAN_LIMITS: Record<
  ShopPlan,
  { maxProducts: number; ai: boolean; aiMonthlyQuota: number; courierBooking: boolean }
> = {
  free: { maxProducts: 20, ai: false, aiMonthlyQuota: 0, courierBooking: false },
  standard: { maxProducts: 1000, ai: false, aiMonthlyQuota: 0, courierBooking: true },
  pro: { maxProducts: 5000, ai: true, aiMonthlyQuota: 1000, courierBooking: true },
};

export const TRIAL_DAYS = 14;

/** Icons a seller can pick for a trust badge — a small, safe set. */
export const RTO_APPLY_TO = ['high', 'watch', 'all'] as const;
export type RtoApplyTo = (typeof RTO_APPLY_TO)[number];

export interface RtoShieldRule {
  enabled: boolean;
  applyTo: RtoApplyTo;
  requireOtp: boolean;
  advancePoisha: number;
}

export const DEFAULT_RTO_SHIELD: RtoShieldRule = {
  enabled: false,
  applyTo: 'high',
  requireOtp: true,
  advancePoisha: 0,
};

export const TRUST_BADGE_ICONS = ['shield', 'truck', 'qr', 'gift', 'check'] as const;
export type TrustBadgeIcon = (typeof TRUST_BADGE_ICONS)[number];

export interface ShopFeatures {
  /** Warranty fields and displays. Off for shops that sell clothes, food… */
  warranty: boolean;
  /** Per-unit grading and the QR verification pages. */
  usedUnits: boolean;
  /** New / pre-owned condition badges. */
  condition: boolean;
}

/** One weekday's trading hours. Minutes since local midnight. */
export interface ShopDayHours {
  closed: boolean;
  openMinute: number;
  closeMinute: number;
}

/**
 * When the shop actually trades. Off by default: a shop that never set hours
 * must keep behaving exactly as it did before this existed.
 */
export interface ShopHours {
  enabled: boolean;
  /** Indexed 0 = Sunday … 6 = Saturday, matching the local week. */
  days: ShopDayHours[];
  /**
   * Whether a buyer can still order while the shop is shut. True for a shop
   * that ships the next morning; false for one that cooks to order and
   * cannot honour an order placed at 3am.
   */
  acceptOrdersWhenClosed: boolean;
}

/** 10:00–22:00 every day — a plausible starting point, never imposed. */
export const DEFAULT_SHOP_HOURS: ShopHours = {
  enabled: false,
  days: Array.from({ length: 7 }, () => ({
    closed: false,
    openMinute: 10 * 60,
    closeMinute: 22 * 60,
  })),
  acceptOrdersWhenClosed: true,
};

/**
 * Everything an electronics shop needs is on by default — that is what this
 * platform was first built for — but no shop is forced to carry a concept it
 * does not use.
 */
export const DEFAULT_FEATURES: ShopFeatures = {
  warranty: true,
  usedUnits: true,
  condition: true,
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

  /**
   * One line under the shop name — what this shop sells, in the seller's own
   * words ("Router · Mini PC · SSD", "শাড়ি ও থ্রি-পিস", "মোবাইল সার্ভিসিং").
   * Every kind of shop needs a different one, so it is never hardcoded.
   */
  @Prop({ trim: true })
  tagline?: string;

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

  /**
   * Flat discount in poisha for any pickup order, e.g. ৳50 off for collecting
   * from the shop. A product can override it with its own amount.
   */
  @Prop({ min: 0, default: 0, validate: Number.isInteger })
  pickupDiscountPoisha: number;

  /** Freeform description, e.g. "৳200 off on pickup for SSDs". */
  @Prop({ trim: true })
  pickupDiscountRules?: string;

  /**
   * Trading hours. Stored as a plain object — a Mongoose sub-document would
   * leak its internals the moment anything spread it into an API response.
   */
  @Prop({ type: Object, default: () => ({ ...DEFAULT_SHOP_HOURS }) })
  hours?: ShopHours;

  /**
   * Per-shop tone rules for the inbox assistant, e.g. "আমরা শব্দ ব্যবহার
   * করবে না". Appended to the grounding prompt; cannot override grounding.
   */
  @Prop({ trim: true })
  answerStyle?: string;

  /**
   * Steadfast courier merchant credentials (per shop — every seller connects
   * their own account). null = not connected. Never exposed on public routes.
   */
  @Prop({
    type: raw({
      apiKey: { type: String, required: true, trim: true },
      secretKey: { type: String, required: true, trim: true },
    }),
    default: null,
    _id: false,
  })
  steadfast: { apiKey: string; secretKey: string } | null;

  /** Pathao merchant API credentials (merchant.pathao.com → Developer API). */
  @Prop({
    type: raw({
      clientId: { type: String, required: true, trim: true },
      clientSecret: { type: String, required: true, trim: true },
      username: { type: String, required: true, trim: true },
      password: { type: String, required: true },
      storeId: { type: Number, required: true, validate: Number.isInteger },
    }),
    default: null,
    _id: false,
  })
  pathao: {
    clientId: string;
    clientSecret: string;
    username: string;
    password: string;
    storeId: number;
  } | null;

  /**
   * Storefront cover image (storage key) — a real banner is far more
   * eye-catching than a coloured header with a monogram.
   */
  @Prop({ trim: true })
  bannerImage?: string;

  /**
   * Standing shop notice shown as a prominent card on the storefront
   * (delivery pause, Eid hours, new stock…) — independent of discounts.
   */
  @Prop({
    type: raw({
      text: { type: String, required: true, trim: true },
      tone: { type: String, required: true, enum: ['info', 'success', 'warning'] },
      active: { type: Boolean, required: true },
    }),
    default: null,
    _id: false,
  })
  notice: { text: string; tone: 'info' | 'success' | 'warning'; active: boolean } | null;

  // ---- subscription ------------------------------------------------------

  @Prop({ type: String, required: true, enum: SHOP_PLANS, default: 'pro' })
  plan: ShopPlan;

  @Prop({ type: String, required: true, enum: PLAN_STATUSES, default: 'trial' })
  planStatus: PlanStatus;

  /** Trial or paid period end. Past this the shop goes read-only. */
  @Prop()
  planExpiresAt?: Date;

  /** AI calls used in the current billing month (reset by aiPeriodStart). */
  @Prop({ default: 0, min: 0 })
  aiUsedThisPeriod: number;

  @Prop()
  aiPeriodStart?: Date;

  /**
   * Per-shop quota override set by the platform admin; null = the plan
   * default from PLAN_LIMITS.
   */
  @Prop({ type: Number, default: null })
  aiQuotaOverride: number | null;

  /**
   * The placeholder shop created alongside the platform operator's account.
   * Hidden from the public sitemap and from the admin shop list — it is not
   * a real seller.
   */
  @Prop({ default: false })
  internal: boolean;

  /** OTP buyer login — enabled per shop by the platform admin. */
  @Prop({ default: false })
  otpLoginEnabled: boolean;

  /**
   * Where a buyer sends an advance (bKash/Nagad personal or merchant number).
   * Shown on the order confirmation screen; null = advances not offered.
   */
  @Prop({
    type: raw({
      bkash: { type: String, trim: true, default: '' },
      nagad: { type: String, trim: true, default: '' },
      instructions: { type: String, trim: true, default: '' },
    }),
    default: null,
    _id: false,
  })
  advancePayment: { bkash: string; nagad: string; instructions: string } | null;

  /**
   * RTO shield: which storefront order requests must be verified by the
   * buyer before the seller books a courier. COD return-to-origin runs
   * 20-40% nationally and each failed delivery costs ৳100-200, so risky
   * phones prove intent first; everyone else feels nothing.
   *
   *  applyTo  'high'  — only phones with a bad return history
   *           'watch' — any phone with at least one return/cancel
   *           'all'   — every storefront order (sellers burned before)
   *  requireOtp        — buyer confirms a 6-digit SMS code
   *  advancePoisha     — buyer must claim a bKash/Nagad advance (0 = off)
   */
  @Prop({
    type: raw({
      enabled: { type: Boolean, default: false },
      applyTo: { type: String, enum: RTO_APPLY_TO, default: 'high' },
      requireOtp: { type: Boolean, default: true },
      advancePoisha: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    }),
    default: null,
    _id: false,
  })
  rtoShield: RtoShieldRule | null;

  /**
   * Which concepts this shop actually uses. Undefined = the electronics
   * defaults, so existing shops keep behaving exactly as before.
   */
  @Prop({ type: Object, default: null })
  features: ShopFeatures | null;

  /**
   * The badges above the product grid. undefined = a sensible default built
   * from the shop's features; [] = the seller chose to show none.
   */
  @Prop({
    type: [
      raw({
        icon: { type: String, required: true, enum: TRUST_BADGE_ICONS },
        text: { type: String, required: true, trim: true },
      }),
    ],
    default: undefined,
  })
  trustBadges?: Array<{ icon: TrustBadgeIcon; text: string }> | null;

  /**
   * Where buyers can chat. Most F-commerce buyers never fill a form — they
   * message. Empty means the button is simply not shown.
   */
  @Prop({ trim: true })
  whatsapp?: string;

  /** Page username or full m.me/facebook.com link. */
  @Prop({ trim: true })
  messenger?: string;

  /**
   * Facebook Pixel id for this shop's storefront. Social traffic is where
   * these shops actually live, so retargeting matters more than SEO here.
   */
  @Prop({ trim: true })
  facebookPixelId?: string;

  /** Warranty-void conditions; undefined = DEFAULT_WARRANTY_EXCLUSIONS. */
  @Prop({ type: [String], default: undefined })
  warrantyExclusions?: string[];

  /**
   * Storefront theme config. Stored loosely (Mixed) — shape is enforced by
   * the ThemeDto on write and normalized on read; absent = DEFAULT_THEME.
   */
  @Prop({ type: SchemaTypes.Mixed, default: null })
  theme?: ShopTheme | null;
}

export const ShopSchema = SchemaFactory.createForClass(Shop);
