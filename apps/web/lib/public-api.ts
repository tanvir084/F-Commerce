import { notFound } from 'next/navigation';
import type { ShopTheme } from './theme';

/** Which domain concepts a shop uses; a clothing brand turns warranty off. */
export interface ShopFeatures {
  warranty: boolean;
  usedUnits: boolean;
  condition: boolean;
}

export const ALL_FEATURES_ON: ShopFeatures = {
  warranty: true,
  usedUnits: true,
  condition: true,
};

export type TrustBadgeIcon = 'shield' | 'truck' | 'qr' | 'gift' | 'check';

export interface TrustBadge {
  icon: TrustBadgeIcon;
  text: string;
}

/** Server-side fetches for public pages. Revalidates every 60s. */
const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface PublicShopPage {
  shop: {
    name: { bn: string; en: string };
    slug: string;
    contactPhone: string;
    tagline?: string | null;
    pickupPoint: string | null;
    courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
    pickupDiscountPoisha: number;
    pickupDiscountRules: string | null;
    whatsapp?: string | null;
    messenger?: string | null;
    theme: ShopTheme;
    /** Legacy text-only banner; prefer `promo`. */
    activeBanner: string | null;
    promo?: { text: string | null; image: string | null; endsAt?: string | null } | null;
    bannerImage?: string | null;
    notice?: { text: string; tone: 'info' | 'success' | 'warning' } | null;
    /** Server-computed: a buyer's phone clock must not decide this. */
    hours?: {
      open: boolean;
      enabled: boolean;
      acceptingOrders: boolean;
      opensAt: string | null;
      closesAt: string | null;
    };
    otpLoginEnabled?: boolean;
    facebookPixelId?: string | null;
    features?: ShopFeatures;
    trustBadges?: TrustBadge[];
    pushPublicKey?: string | null;
    advancePayment?: {
      bkash: string | null;
      nagad: string | null;
      instructions: string | null;
    } | null;
  };
  products: Array<{
    id: string;
    name: string;
    category: string;
    condition: 'new' | 'pre-owned';
    pricePoisha: number;
    salePricePoisha: number | null;
    discountPercent: number | null;
    inStock: boolean;
    /** Paused for the rest of the day — back tomorrow, unlike out of stock. */
    soldOutToday?: boolean;
    warrantyMonths: number;
    warrantyUnit?: 'days' | 'months' | 'years';
    warrantyNotes?: string;
    /** Out of stock but still orderable, against a promised date. */
    preOrder?: { expectedAt: string | null; advancePoisha: number } | null;
    pickupDiscountPoisha: number;
    options?: Array<{ name: string; values: string[] }>;
    /** Present when the product is sold in variants; price is per variant. */
    variants?: Array<{
      id: string;
      values: string[];
      label: string;
      pricePoisha: number;
      inStock: boolean;
    }>;
    specs: Array<{ label: string; value: string }>;
    images: string[];
    rating?: { average: number; count: number } | null;
  }>;
}

export interface PublicVerification {
  unit: {
    /** null on a unit sold as new — nothing was graded. */
    healthPercent: number | null;
    grade: 'A' | 'B' | 'C' | null;
    testNotes: string | null;
    /** When the unit was handed to the buyer, if it went out on an order. */
    soldAt?: string | null;
    warrantyStart: string | null;
    warrantyEnd: string | null;
    /** Computed by the API so the answer does not depend on the phone's clock. */
    warrantyDaysLeft?: number | null;
    warrantyActive?: boolean;
    warranty?: { value: number; unit: 'days' | 'months' | 'years' };
    serials?: Array<{ label: string; value: string }>;
    images?: string[];
  };
  product: {
    name: string;
    category: string;
    condition: 'new' | 'pre-owned';
    warrantyMonths: number;
    warrantyNotes: string | null;
  };
  shop: {
    name: { bn: string; en: string };
    slug: string;
    contactPhone: string;
    features?: ShopFeatures;
  };
  warrantyExclusions?: string[];
}

async function fetchPublic<T>(path: string, noStore = false): Promise<T> {
  const res = await fetch(
    `${API_URL}${path}`,
    noStore ? { cache: 'no-store' } : { next: { revalidate: 60 } },
  );
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Public API failed: ${res.status}`);
  return res.json() as Promise<T>;
}

/** noStore: the design editor's live preview must never see cached data. */
export const getShopPage = (slug: string, opts?: { noStore?: boolean }) =>
  fetchPublic<PublicShopPage>(
    `/public/shops/${encodeURIComponent(slug)}`,
    opts?.noStore ?? false,
  );

export const getVerification = (publicSlug: string) =>
  fetchPublic<PublicVerification>(
    `/public/verify/${encodeURIComponent(publicSlug)}`,
  );

/**
 * Sitemap input. Never throws: a build (or a request) while the API is down
 * should produce an empty sitemap, not fail — an unreachable API must not be
 * able to break the whole site.
 */
export const getAllShopSlugs = async (): Promise<
  Array<{ slug: string; updatedAt: string }>
> => {
  try {
    const res = await fetch(`${API_URL}/public/shops`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    return (await res.json()) as Array<{ slug: string; updatedAt: string }>;
  } catch {
    return [];
  }
};
