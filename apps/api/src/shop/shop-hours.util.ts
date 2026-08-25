import {
  DEFAULT_SHOP_HOURS,
  ShopDayHours,
  ShopDocument,
  ShopHours,
} from '../schemas';
import { formatShopMinute, shopClock } from '../common/shop-time';

const DAY_MINUTES = 24 * 60;

export interface ShopOpenState {
  /** False only when hours are enabled and the shop is currently shut. */
  open: boolean;
  /** Whether the seller configured hours at all. */
  enabled: boolean;
  /** Orders allowed right now. */
  acceptingOrders: boolean;
  /** "১০:০০" — when it opens next, for a buyer who arrived too early. */
  opensAt: string | null;
  /** "২২:০০" — when it shuts, shown while open. */
  closesAt: string | null;
}

function dayOf(hours: ShopHours, weekday: number): ShopDayHours {
  // A public storefront must render whatever is stored, so fall back twice:
  // to the default week, then to a plausible day.
  return (
    hours.days?.[weekday] ??
    DEFAULT_SHOP_HOURS.days[weekday] ??
    DEFAULT_SHOP_HOURS.days[0]
  );
}

/** Whether `minute` falls inside a day's window, allowing it to wrap midnight. */
function within(day: ShopDayHours, minute: number): boolean {
  if (day.closed) return false;
  const { openMinute, closeMinute } = day;
  // A window that closes at or before it opens runs past midnight — a shop
  // trading 18:00–02:00 is open at 1am, not shut for twenty-three hours.
  if (closeMinute <= openMinute) {
    return minute >= openMinute || minute < closeMinute;
  }
  return minute >= openMinute && minute < closeMinute;
}

export function resolveHours(shop: ShopDocument): ShopHours {
  const stored = shop.hours;
  if (!stored) return { ...DEFAULT_SHOP_HOURS };
  return {
    enabled: stored.enabled ?? false,
    acceptOrdersWhenClosed: stored.acceptOrdersWhenClosed ?? true,
    days:
      Array.isArray(stored.days) && stored.days.length === 7
        ? stored.days
        : DEFAULT_SHOP_HOURS.days,
  };
}

/**
 * Merge a partial edit over the stored hours. Toggling "enabled" must not
 * wipe the seven days the seller already set, and vice versa.
 */
export function mergeHours(
  base: ShopHours,
  patch?: Partial<ShopHours> | null,
): ShopHours {
  if (!patch) return base;
  return {
    enabled: patch.enabled ?? base.enabled,
    acceptOrdersWhenClosed:
      patch.acceptOrdersWhenClosed ?? base.acceptOrdersWhenClosed,
    days:
      Array.isArray(patch.days) && patch.days.length === 7 ? patch.days : base.days,
  };
}

/**
 * Is the shop open right now, and if not, when does it open. Computed on the
 * server: a buyer's phone clock decides nothing here, the same reason the
 * warranty countdown is computed server-side.
 */
export function shopOpenState(shop: ShopDocument, now = new Date()): ShopOpenState {
  const hours = resolveHours(shop);
  if (!hours.enabled) {
    return {
      open: true,
      enabled: false,
      acceptingOrders: true,
      opensAt: null,
      closesAt: null,
    };
  }

  const { weekday, minute } = shopClock(now);
  const today = dayOf(hours, weekday);
  const open = within(today, minute);

  return {
    open,
    enabled: true,
    acceptingOrders: open || hours.acceptOrdersWhenClosed,
    opensAt: open ? null : formatShopMinute(nextOpenMinute(hours, weekday, minute)),
    closesAt: open ? formatShopMinute(today.closeMinute) : null,
  };
}

/**
 * The opening time to quote a buyer who arrived while the shop is shut —
 * later today if it has not opened yet, otherwise the next trading day.
 * Falls back to the current minute if every day is marked closed, so a
 * misconfigured shop shows a time rather than crashing.
 */
function nextOpenMinute(hours: ShopHours, weekday: number, minute: number): number {
  const today = dayOf(hours, weekday);
  if (!today.closed && minute < today.openMinute) return today.openMinute;
  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const day = dayOf(hours, (weekday + ahead) % 7);
    if (!day.closed) return day.openMinute;
  }
  return minute % DAY_MINUTES;
}
