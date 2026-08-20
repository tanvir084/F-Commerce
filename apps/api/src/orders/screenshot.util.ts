/** Pure helpers for screenshot-to-order extraction (unit-tested). */

export interface ExtractedItem {
  name: string;
  qty: number;
}

export interface ExtractedOrder {
  buyerName: string | null;
  buyerPhone: string | null;
  address: string | null;
  channel: 'courier' | 'pickup' | null;
  items: ExtractedItem[];
}

const BN_DIGITS: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

/** "+৮৮০ ১৭১১-১২৩৪৫৬" → "01711123456"; returns cleaned digits either way. */
export function normalizeBdPhone(raw: string): string {
  let digits = raw
    .split('')
    .map((c) => BN_DIGITS[c] ?? c)
    .join('')
    .replace(/[^\d]/g, '');
  if (digits.startsWith('880')) digits = `0${digits.slice(3)}`;
  if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`;
  return digits;
}

export const isValidBdPhone = (phone: string) => /^01\d{9}$/.test(phone);

/** Model output → JSON: tolerate ``` fences and prose around the object. */
export function parseModelJson(text: string): ExtractedOrder | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const raw = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const channel = raw.channel === 'courier' || raw.channel === 'pickup' ? raw.channel : null;
    const items = Array.isArray(raw.items)
      ? (raw.items as Array<Record<string, unknown>>)
          .filter((i) => typeof i?.name === 'string' && (i.name as string).trim())
          .map((i) => ({
            name: (i.name as string).trim(),
            qty:
              typeof i.qty === 'number' && Number.isInteger(i.qty) && i.qty >= 1
                ? Math.min(i.qty, 20)
                : 1,
          }))
      : [];
    return {
      buyerName: typeof raw.buyerName === 'string' && raw.buyerName.trim() ? raw.buyerName.trim() : null,
      buyerPhone: typeof raw.buyerPhone === 'string' && raw.buyerPhone.trim() ? raw.buyerPhone.trim() : null,
      address: typeof raw.address === 'string' && raw.address.trim() ? raw.address.trim() : null,
      channel,
      items,
    };
  } catch {
    return null;
  }
}

const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9ঀ-৿]+/g, ' ')
    .split(' ')
    .filter((t) => t.length > 1);

/**
 * Fuzzy-match an extracted item name against the catalogue: the product whose
 * name tokens are best covered by the item text wins; below 50% coverage we
 * leave the item unmatched rather than guess.
 */
export function matchProduct<T extends { id: string; name: string }>(
  itemName: string,
  products: T[],
): T | null {
  const itemTokens = new Set(tokenize(itemName));
  if (itemTokens.size === 0) return null;

  let best: { product: T; score: number } | null = null;
  for (const product of products) {
    const tokens = tokenize(product.name);
    if (tokens.length === 0) continue;
    const hit = tokens.filter((t) => itemTokens.has(t)).length;
    const score = hit / tokens.length;
    if (score > (best?.score ?? 0)) best = { product, score };
  }
  return best && best.score >= 0.5 ? best.product : null;
}
