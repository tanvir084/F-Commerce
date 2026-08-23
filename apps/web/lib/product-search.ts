/**
 * Storefront search. Category tabs stop working somewhere past forty
 * products, and a buyer who already knows what they want should not have to
 * hunt for the right tab.
 *
 * Deliberately a plain substring match over the fields a buyer would type:
 * the product name, its category, and its spec values ("8GB", "Gigabit").
 * No fuzzy matching — a Bangladeshi catalogue mixes Bengali and English in
 * one string, and approximate matching there produces confident nonsense.
 */

export interface SearchableProduct {
  name: string;
  category: string;
  specs?: Array<{ label: string; value: string }>;
  options?: Array<{ name: string; values: string[] }>;
}

/** Bengali digits typed on a Bangla keyboard, folded to ASCII. */
const BN_DIGITS: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

/**
 * Fold a string for comparison: lowercase, Bengali digits to ASCII, and
 * punctuation and spacing dropped so "8 GB", "8gb" and "৮GB" all match.
 */
export function foldForSearch(value: string): string {
  return value
    .split('')
    .map((c) => BN_DIGITS[c] ?? c)
    .join('')
    .toLowerCase()
    .replace(/[\s\-_/(),.]+/g, '');
}

/** Everything about a product a buyer might search by. */
function haystack(product: SearchableProduct): string {
  return foldForSearch(
    [
      product.name,
      product.category,
      ...(product.specs ?? []).flatMap((s) => [s.label, s.value]),
      ...(product.options ?? []).flatMap((o) => [o.name, ...o.values]),
    ].join(' '),
  );
}

/**
 * Every whitespace-separated term must appear somewhere, so "archer router"
 * narrows rather than widens. A blank query matches everything.
 */
export function matchesQuery(product: SearchableProduct, query: string): boolean {
  const terms = query.trim().split(/\s+/).filter(Boolean).map(foldForSearch);
  if (terms.length === 0) return true;
  const text = haystack(product);
  return terms.every((term) => term.length > 0 && text.includes(term));
}

export function searchProducts<T extends SearchableProduct>(
  products: T[],
  query: string,
): T[] {
  if (!query.trim()) return products;
  return products.filter((p) => matchesQuery(p, query));
}
