import { ChunkSource } from './types';

/**
 * Chunking strategy (BUILD_PLAN Week 4): exactly one chunk per product and one
 * per policy entry. Each chunk mixes Bengali and English keywords so that both
 * "আর্চার সি৬ এর দাম কত?" and "archer c6 price" land on the same vector.
 */

/** Category → Bengali keyword(s). Extend as the catalogue grows. */
const CATEGORY_BN: Record<string, string> = {
  router: 'রাউটার ওয়াইফাই wifi',
  'mini pc': 'মিনি পিসি কম্পিউটার desktop computer',
  'mini-pc': 'মিনি পিসি কম্পিউটার desktop computer',
  ssd: 'এসএসডি স্টোরেজ storage drive',
  ram: 'র‍্যাম মেমোরি memory',
  cpu: 'প্রসেসর processor সিপিইউ',
  motherboard: 'মাদারবোর্ড মেইনবোর্ড mainboard',
  monitor: 'মনিটর ডিসপ্লে display',
  switch: 'সুইচ নেটওয়ার্ক network',
  combo: 'কম্বো প্যাকেজ package bundle',
  laptop: 'ল্যাপটপ নোটবুক notebook',
};

export interface ProductLike {
  _id: unknown;
  shopId: unknown;
  name: string;
  category: string;
  condition: 'new' | 'pre-owned';
  pricePoisha: number;
  stock: number;
  warrantyMonths: number;
  warrantyNotes?: string;
  pickupDiscountPoisha: number;
  specs: Array<{ label: string; value: string }>;
  /** Per-variant prices, so "8 GB কত?" retrieves the right number. */
  variants?: Array<{ values: string[]; pricePoisha: number; stock: number }>;
}

/**
 * Which domain concepts the shop uses. A shop with warranty off should never
 * have "no warranty" indexed — the assistant would then answer questions the
 * shop does not deal in.
 */
export interface ShopFeaturesLike {
  warranty?: boolean;
  condition?: boolean;
}

export interface PolicyLike {
  _id: unknown;
  shopId: unknown;
  title: string;
  body: string;
}

export function buildProductChunk(
  product: ProductLike,
  features: ShopFeaturesLike = {},
): ChunkSource {
  const hasWarranty = features.warranty !== false;
  const hasCondition = features.condition !== false;
  const taka = product.pricePoisha / 100;
  const conditionLine =
    product.condition === 'new'
      ? 'নতুন new intact'
      : 'ব্যবহৃত used pre-owned পুরাতন second hand';
  const stockLine =
    product.stock > 0 ? 'in stock আছে available' : 'stock out নেই unavailable';
  const categoryBn = CATEGORY_BN[product.category.toLowerCase()] ?? '';

  const lines = [
    product.name,
    `Category: ${product.category} ${categoryBn}`.trim(),
    hasCondition ? `Condition: ${conditionLine}` : '',
    (product.variants?.length ?? 0) > 0
      ? `দাম Price: ৳${taka} taka থেকে from (সবচেয়ে কম variant)`
      : `দাম Price: ৳${taka} taka (${product.pricePoisha} poisha)`,
    `Stock: ${stockLine}`,
    !hasWarranty
      ? ''
      : product.warrantyMonths > 0
        ? `Warranty ওয়ারেন্টি: ${product.warrantyMonths} months মাস${
            product.warrantyNotes ? ` — ${product.warrantyNotes}` : ''
          }`
        : 'Warranty ওয়ারেন্টি: নেই no warranty',
    product.pickupDiscountPoisha > 0
      ? `Pickup discount ছাড়: ৳${product.pickupDiscountPoisha / 100}`
      : '',
    ...(product.variants ?? []).map((v) => {
      const label = v.values.filter(Boolean).join(' / ');
      const stock = v.stock > 0 ? 'in stock আছে' : 'stock out নেই';
      return `Variant ${label}: ৳${v.pricePoisha / 100} taka — ${stock}`;
    }),
    ...product.specs.map((s) => `${s.label}: ${s.value}`),
  ].filter(Boolean);

  return {
    entityType: 'product',
    entityId: String(product._id),
    shopId: String(product.shopId),
    text: lines.join('\n'),
    meta: {
      name: product.name,
      category: product.category,
      condition: product.condition,
      pricePoisha: product.pricePoisha,
      stock: product.stock,
      warrantyMonths: product.warrantyMonths,
    },
  };
}

export function buildPolicyChunk(policy: PolicyLike): ChunkSource {
  return {
    entityType: 'policy',
    entityId: String(policy._id),
    shopId: String(policy.shopId),
    text: [
      `Shop policy দোকানের নিয়ম: ${policy.title}`,
      policy.body,
    ].join('\n'),
    meta: { title: policy.title },
  };
}
