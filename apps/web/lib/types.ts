export type ProductCondition = 'new' | 'pre-owned';
export type UnitGrade = 'A' | 'B' | 'C';

export interface Spec {
  label: string;
  value: string;
}

export interface ProductImage {
  key: string;
  url: string;
}

/** An option axis, e.g. RAM → 4 GB / 8 GB. At most two per product. */
export interface ProductOption {
  name: string;
  values: string[];
}

export interface ProductVariant {
  id: string;
  /** Positionally matches `options`. */
  values: string[];
  label: string;
  pricePoisha: number;
  stock: number;
  buyPricePoisha: number;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  condition: ProductCondition;
  pricePoisha: number;
  buyPricePoisha: number;
  stock: number;
  warrantyMonths: number;
  warrantyUnit: 'days' | 'months' | 'years';
  warrantyNotes?: string;
  preOrderEnabled: boolean;
  /** Paused until the shop's next local midnight — clears itself. */
  soldOutToday?: boolean;
  soldOutUntil?: string | null;
  preOrderExpectedAt: string | null;
  preOrderAdvancePoisha: number;
  /** null = follow the shop's pickup discount. */
  pickupDiscountPoisha: number | null;
  options: ProductOption[];
  variants: ProductVariant[];
  specs: Spec[];
  images: ProductImage[];
  createdAt: string;
}

export interface UsedUnit {
  id: string;
  productId: string;
  /** null on a unit sold as new — there is nothing to grade. */
  healthPercent: number | null;
  grade: UnitGrade | null;
  testNotes?: string;
  /** The sale this physical unit went out on, if the seller linked it. */
  orderId?: string | null;
  /** Stamped when that order is delivered. */
  soldAt?: string | null;
  warrantyStart?: string;
  warrantyOverride: { value: number; unit: 'days' | 'months' | 'years' } | null;
  serials?: Array<{ label: string; value: string }>;
  images?: Array<{ key: string; url: string }>;
  publicSlug: string;
}

export interface ProductDetail extends Product {
  usedUnits: UsedUnit[];
}

export interface AuthResult {
  token: string;
  shop: {
    id: string;
    slug: string;
    name: { bn: string; en: string };
    contactPhone: string;
  };
}
