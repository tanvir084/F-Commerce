'use client';

/**
 * Buyer-side API client. Tokens are stored PER SHOP: the same browser can be
 * logged in to several shops at once, and one shop's token is never sent to
 * another's endpoints.
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const key = (slug: string) => `fc_customer_${slug}`;

export function getCustomerToken(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(key(slug));
}

export function setCustomerToken(slug: string, token: string) {
  localStorage.setItem(key(slug), token);
}

export function clearCustomerToken(slug: string) {
  localStorage.removeItem(key(slug));
}

export class CustomerApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function customerApi<T>(
  slug: string,
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.auth !== false) {
    const token = getCustomerToken(slug);
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(
    `${API_URL}/public/shops/${encodeURIComponent(slug)}/account${path}`,
    {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    },
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && opts.auth !== false) clearCustomerToken(slug);
    const message = Array.isArray(data.message)
      ? data.message.join(', ')
      : (data.message ?? 'Something went wrong');
    throw new CustomerApiError(res.status, message);
  }
  return data as T;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
}

export interface CustomerOrder {
  id: string;
  reference: string;
  status: string;
  channel: 'courier' | 'pickup';
  items: Array<{ name: string; qty: number; unitPricePoisha: number }>;
  subtotalPoisha: number;
  courierPoisha: number;
  codDuePoisha: number;
  tracking: { code: string; url: string } | null;
  createdAt: string;
}
