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
  pickupDiscountPoisha: number;
  specs: Spec[];
  images: ProductImage[];
  createdAt: string;
}

export interface UsedUnit {
  id: string;
  productId: string;
  healthPercent: number;
  grade: UnitGrade;
  testNotes?: string;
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
