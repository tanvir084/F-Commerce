import { ShopDocument } from '../schemas';
import { formatShopMinute, nextShopMidnight, shopClock } from '../common/shop-time';
import { mergeHours, resolveHours, shopOpenState } from './shop-hours.util';

/** A shop is only ever a bag of hours as far as these functions care. */
const shopWith = (hours: unknown) => ({ hours }) as unknown as ShopDocument;

const day = (openMinute: number, closeMinute: number, closed = false) => ({
  closed,
  openMinute,
  closeMinute,
});

/** Seven identical days. */
const everyDay = (d: ReturnType<typeof day>) => Array.from({ length: 7 }, () => d);

/** A UTC instant that reads as the given Dhaka wall-clock time. Dhaka = UTC+6. */
function dhaka(isoDate: string, hh: number, mm = 0): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  // Subtract the offset in milliseconds — subtracting it from `hh` would go
  // negative before 06:00 and silently produce an invalid date.
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - 6 * 60 * 60_000);
}

describe('shop opening hours', () => {
  describe('a shop that never set hours', () => {
    it('is always open — the feature must not change existing shops', () => {
      const state = shopOpenState(shopWith(undefined));
      expect(state).toMatchObject({ open: true, enabled: false, acceptingOrders: true });
    });

    it('is still always open once hours exist but are disabled', () => {
      const state = shopOpenState(
        shopWith({ enabled: false, days: everyDay(day(600, 1320)), acceptOrdersWhenClosed: false }),
      );
      expect(state.open).toBe(true);
      expect(state.acceptingOrders).toBe(true);
    });
  });

  describe('an ordinary 10:00–22:00 shop', () => {
    const shop = shopWith({
      enabled: true,
      days: everyDay(day(10 * 60, 22 * 60)),
      acceptOrdersWhenClosed: true,
    });

    // 2026-08-24 is a Monday.
    it('is shut before opening, and says when it opens', () => {
      const state = shopOpenState(shop, dhaka('2026-08-24', 9));
      expect(state.open).toBe(false);
      expect(state.opensAt).toBe('১০:০০');
    });

    it('is open at midday, and says when it shuts', () => {
      const state = shopOpenState(shop, dhaka('2026-08-24', 12));
      expect(state.open).toBe(true);
      expect(state.closesAt).toBe('২২:০০');
      expect(state.opensAt).toBeNull();
    });

    it('is open at the opening minute and shut at the closing minute', () => {
      expect(shopOpenState(shop, dhaka('2026-08-24', 10)).open).toBe(true);
      expect(shopOpenState(shop, dhaka('2026-08-24', 22)).open).toBe(false);
    });

    it('is shut after closing, and quotes tomorrow morning', () => {
      const state = shopOpenState(shop, dhaka('2026-08-24', 23));
      expect(state.open).toBe(false);
      expect(state.opensAt).toBe('১০:০০');
    });

    it('still takes orders while shut, because it said it would', () => {
      expect(shopOpenState(shop, dhaka('2026-08-24', 3)).acceptingOrders).toBe(true);
    });
  });

  describe('a kitchen that cannot cook at 3am', () => {
    const shop = shopWith({
      enabled: true,
      days: everyDay(day(11 * 60, 23 * 60)),
      acceptOrdersWhenClosed: false,
    });

    it('refuses orders while shut', () => {
      expect(shopOpenState(shop, dhaka('2026-08-24', 3)).acceptingOrders).toBe(false);
    });

    it('takes them again once open', () => {
      expect(shopOpenState(shop, dhaka('2026-08-24', 12)).acceptingOrders).toBe(true);
    });
  });

  describe('hours that run past midnight', () => {
    // 18:00–02:00 — a shop open at 1am is open, not shut for 23 hours.
    const shop = shopWith({
      enabled: true,
      days: everyDay(day(18 * 60, 2 * 60)),
      acceptOrdersWhenClosed: false,
    });

    it('is open late in the evening', () => {
      expect(shopOpenState(shop, dhaka('2026-08-24', 20)).open).toBe(true);
    });

    it('is open after midnight', () => {
      expect(shopOpenState(shop, dhaka('2026-08-24', 1)).open).toBe(true);
    });

    it('is shut in the afternoon', () => {
      const state = shopOpenState(shop, dhaka('2026-08-24', 15));
      expect(state.open).toBe(false);
      expect(state.opensAt).toBe('১৮:০০');
    });
  });

  describe('a weekly closing day', () => {
    // Friday (weekday 5) shut; everything else 10:00–22:00.
    const days = everyDay(day(10 * 60, 22 * 60));
    days[5] = day(0, 0, true);
    const shop = shopWith({ enabled: true, days, acceptOrdersWhenClosed: false });

    it('is shut all day on the closing day', () => {
      // 2026-08-28 is a Friday.
      expect(shopOpenState(shop, dhaka('2026-08-28', 13)).open).toBe(false);
    });

    it('quotes the next trading day, skipping the closed one', () => {
      const state = shopOpenState(shop, dhaka('2026-08-28', 13));
      expect(state.opensAt).toBe('১০:০০');
    });

    it('is open the day before as normal', () => {
      expect(shopOpenState(shop, dhaka('2026-08-27', 13)).open).toBe(true);
    });
  });

  describe('a shop configured into a corner', () => {
    it('does not hang or crash when every day is closed', () => {
      const shop = shopWith({
        enabled: true,
        days: everyDay(day(0, 0, true)),
        acceptOrdersWhenClosed: false,
      });
      const state = shopOpenState(shop, dhaka('2026-08-24', 13));
      expect(state.open).toBe(false);
      expect(state.opensAt).not.toBeNull();
    });

    it('falls back to defaults when the stored days are the wrong length', () => {
      const shop = shopWith({ enabled: true, days: [day(60, 120)], acceptOrdersWhenClosed: true });
      expect(resolveHours(shop).days).toHaveLength(7);
    });
  });

  describe('merging a partial edit', () => {
    const base = resolveHours(shopWith(undefined));

    it('toggling enabled keeps the seven days already set', () => {
      const custom = { ...base, days: everyDay(day(9 * 60, 17 * 60)) };
      expect(mergeHours(custom, { enabled: true }).days[0].openMinute).toBe(9 * 60);
    });

    it('sending new days keeps the enabled flag', () => {
      const merged = mergeHours({ ...base, enabled: true }, { days: everyDay(day(8 * 60, 20 * 60)) });
      expect(merged.enabled).toBe(true);
      expect(merged.days[0].closeMinute).toBe(20 * 60);
    });

    it('ignores a days array of the wrong length rather than storing it', () => {
      expect(mergeHours(base, { days: [day(1, 2)] }).days).toHaveLength(7);
    });
  });
});

describe('shop-local time', () => {
  it('reads the weekday and minute in Dhaka, not UTC', () => {
    // 2026-08-24 01:00 Dhaka is 2026-08-23 19:00 UTC — a different day.
    const clock = shopClock(new Date('2026-08-23T19:00:00Z'));
    expect(clock.weekday).toBe(1); // Monday
    expect(clock.minute).toBe(60);
  });

  it('puts the next midnight at Dhaka midnight, not the server\'s', () => {
    const at = nextShopMidnight(new Date('2026-08-23T19:00:00Z'));
    // 23 hours later: 2026-08-24 18:00 UTC = 2026-08-25 00:00 Dhaka.
    expect(at.toISOString()).toBe('2026-08-24T18:00:00.000Z');
  });

  it('formats times in Bengali digits', () => {
    expect(formatShopMinute(9 * 60 + 5)).toBe('০৯:০৫');
    expect(formatShopMinute(23 * 60 + 59)).toBe('২৩:৫৯');
    expect(formatShopMinute(0)).toBe('০০:০০');
  });
});
