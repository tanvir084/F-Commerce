/**
 * Money convention (CLAUDE.md): stored as integer poisha, displayed in
 * Bengali numerals with ৳. 289900 poisha → "৳২,৮৯৯".
 */
const bengali = new Intl.NumberFormat('bn-BD-u-nu-beng', {
  maximumFractionDigits: 2,
});

export function formatTaka(pricePoisha: number): string {
  return `৳${bengali.format(pricePoisha / 100)}`;
}

/** For form inputs: poisha → plain taka number string ("2899"). */
export function poishaToTakaInput(pricePoisha: number): string {
  const taka = pricePoisha / 100;
  return Number.isInteger(taka) ? String(taka) : taka.toFixed(2);
}

/** For form submits: taka input string ("2899" or "2899.5") → integer poisha. */
export function takaInputToPoisha(input: string): number {
  return Math.round(parseFloat(input) * 100);
}
