/**
 * Shop-local time. Bangladesh is UTC+6 year-round with no daylight saving,
 * so a fixed offset is correct here and avoids a timezone database. If this
 * platform ever serves a second country, this is the single place to change.
 */
export const SHOP_UTC_OFFSET_MINUTES = 6 * 60;

const DAY_MINUTES = 24 * 60;

/** Weekday index as the shop experiences it: 0 = Sunday … 6 = Saturday. */
export interface ShopClock {
  weekday: number;
  /** Minutes since the shop's local midnight. */
  minute: number;
}

export function shopClock(now: Date): ShopClock {
  const shifted = new Date(now.getTime() + SHOP_UTC_OFFSET_MINUTES * 60_000);
  return {
    weekday: shifted.getUTCDay(),
    minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/**
 * The instant the shop's next local midnight falls, as a real UTC Date.
 * "Sold out for today" expires here — never at the server's midnight, which
 * in Bangladesh is six hours into the following afternoon.
 */
export function nextShopMidnight(now: Date): Date {
  const { minute } = shopClock(now);
  return new Date(now.getTime() + (DAY_MINUTES - minute) * 60_000);
}

/** "১০:৩০" — a time a Bengali-reading buyer can act on. */
export function formatShopMinute(minute: number): string {
  const normalised = ((minute % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const hh = Math.floor(normalised / 60);
  const mm = normalised % 60;
  const digits = (n: number, width: number) =>
    String(n)
      .padStart(width, '0')
      .replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  return `${digits(hh, 2)}:${digits(mm, 2)}`;
}
