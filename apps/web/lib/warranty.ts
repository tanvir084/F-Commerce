import { toBengaliDigits } from '@/lib/format';

export type WarrantyUnit = 'days' | 'months' | 'years';

/**
 * How much cover is left, in the words a buyer standing in the shop wants.
 * Kept away from the page so the wording can be tested — this single line is
 * the reason most people scan the sticker at all.
 *
 * `daysLeft` comes from the API (server clock), so a phone set to the wrong
 * date cannot turn a live warranty into an expired one.
 */
export function warrantyHeadline(daysLeft: number | null): string | null {
  if (daysLeft === null || !Number.isFinite(daysLeft)) return null;
  if (daysLeft < 0) return `${toBengaliDigits(Math.abs(daysLeft))} দিন আগে শেষ হয়েছে`;
  if (daysLeft === 0) return 'আজই শেষ দিন';
  // Past two months, a month count reads better than a three-digit day count.
  if (daysLeft > 60) return `আর ${toBengaliDigits(Math.floor(daysLeft / 30))} মাস বাকি`;
  return `আর ${toBengaliDigits(daysLeft)} দিন বাকি`;
}

/** Bengali label for a warranty period unit. */
export function warrantyUnitLabel(unit: WarrantyUnit): string {
  return unit === 'days' ? 'দিন' : unit === 'years' ? 'বছর' : 'মাস';
}
