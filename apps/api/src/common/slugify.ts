/**
 * "TP-Link Archer C6!" → "tp-link-archer-c6". Non-latin scripts (e.g. Bengali)
 * strip to "" — callers must handle the empty case with a fallback.
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
