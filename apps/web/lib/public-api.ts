import { notFound } from 'next/navigation';
import type { ShopTheme } from './theme';

/** Server-side fetches for public pages. Revalidates every 60s. */
const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface PublicShopPage {
  shop: {
    name: { bn: string; en: string };
    slug: string;
    contactPhone: string;
    pickupPoint: string | null;
    courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
    pickupDiscountRules: string | null;
    theme: ShopTheme;
  };
  products: Array<{
    id: string;
    name: string;
    category: string;
    condition: 'new' | 'pre-owned';
    pricePoisha: number;
    inStock: boolean;
    warrantyMonths: number;
    warrantyNotes?: string;
    pickupDiscountPoisha: number;
    specs: Array<{ label: string; value: string }>;
    images: string[];
  }>;
}

export interface PublicVerification {
  unit: {
    healthPercent: number;
    grade: 'A' | 'B' | 'C';
    testNotes: string | null;
    warrantyStart: string | null;
    warrantyEnd: string | null;
  };
  product: {
    name: string;
    category: string;
    condition: 'new' | 'pre-owned';
    warrantyMonths: number;
    warrantyNotes: string | null;
  };
  shop: { name: { bn: string; en: string }; slug: string; contactPhone: string };
}

async function fetchPublic<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { next: { revalidate: 60 } });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Public API failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export const getShopPage = (slug: string) =>
  fetchPublic<PublicShopPage>(`/public/shops/${encodeURIComponent(slug)}`);

export const getVerification = (publicSlug: string) =>
  fetchPublic<PublicVerification>(
    `/public/verify/${encodeURIComponent(publicSlug)}`,
  );

export const getAllShopSlugs = async (): Promise<
  Array<{ slug: string; updatedAt: string }>
> => {
  const res = await fetch(`${API_URL}/public/shops`, {
    next: { revalidate: 3600 },
  });
  if (!res.ok) return [];
  return res.json();
};
