/**
 * Money convention (CLAUDE.md): stored as integer poisha, displayed in
 * Bengali numerals with ৳. 289900 poisha → "৳২,৮৯৯".
 */
const bengali = new Intl.NumberFormat('bn-BD-u-nu-beng', {
  maximumFractionDigits: 2,
});

export function formatTaka(pricePoisha: number | null | undefined): string {
  const poisha = Number(pricePoisha);
  if (!Number.isFinite(poisha)) return '৳০';
  return `৳${bengali.format(poisha / 100)}`;
}

/** For form inputs: poisha → plain taka number string ("2899"). */
export function poishaToTakaInput(pricePoisha: number | null | undefined): string {
  const poisha = Number(pricePoisha);
  if (!Number.isFinite(poisha)) return '';
  const taka = poisha / 100;
  return Number.isInteger(taka) ? String(taka) : taka.toFixed(2);
}

/**
 * For form submits: taka input string ("2899" or "2899.5") → integer poisha.
 * A blank or malformed input becomes 0 — never NaN, which JSON.stringify
 * would silently turn into null and the API would reject confusingly.
 */
export function takaInputToPoisha(input: string): number {
  const taka = parseFloat(input);
  return Number.isFinite(taka) ? Math.round(taka * 100) : 0;
}

/** Whole-number form input → integer, with a safe fallback. */
export function toInt(input: string, fallback = 0): number {
  const value = parseInt(input, 10);
  return Number.isFinite(value) ? value : fallback;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

/** Buyer-facing numbers are Bengali (CLAUDE.md): 12 → "১২". */
export function toBengaliDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/**
 * One date format for the whole dashboard: "20 Aug 2026". Invalid or missing
 * dates render as an em dash rather than "Invalid Date"/NaN.
 */
const dashboardDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dashboardDate.format(date);
}

/** Same, with the time appended — for run logs and audit trails. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${dashboardDate.format(date)}, ${date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

/** Warranty durations spelled out: never "3 mo". */
export function formatWarranty(
  value: number | null | undefined,
  unit: 'days' | 'months' | 'years' = 'months',
): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 'No warranty';
  const word = n === 1 ? unit.slice(0, -1) : unit;
  return `${n} ${word}`;
}

/**
 * Copy helper that degrades gracefully: navigator.clipboard is undefined on
 * plain-HTTP origins (a self-hosted shop on a LAN IP), where the old code
 * threw an unhandled TypeError.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea fallback */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

