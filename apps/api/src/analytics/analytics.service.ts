import { Injectable } from '@nestjs/common';
import { OrderDocument } from '../schemas';
import { OrderRepository } from '../database/repositories/order.repository';
import { UnansweredRepository } from '../database/repositories/unanswered.repository';

const DAY = 24 * 60 * 60 * 1000;
const WEEKS_IN_CHART = 8;

/** Orders that count as sales (not cancelled/returned, not unconfirmed requests). */
function isSale(order: OrderDocument): boolean {
  return (
    order.status !== 'cancelled' &&
    order.status !== 'returned' &&
    order.status !== 'requested'
  );
}

/**
 * Revenue and cost for one order. Items with no recorded buy price are
 * excluded from BOTH sides: reporting them as pure profit would flatter the
 * numbers, and a seller acting on a wrong margin is worse than one seeing a
 * partial one. `coveredPoisha` says how much of the revenue has a cost.
 */
/**
 * Coupon and pickup discounts are stored on the ORDER (inside subtotalPoisha),
 * not on its items. Charts and margins that sum raw item prices would report
 * revenue the shop never received — and disagree with the tiles, which read
 * subtotalPoisha. This factor spreads the order-level discount across items
 * proportionally, so item revenue sums back to what was actually charged.
 */
function discountScale(order: OrderDocument): number {
  const gross = order.items.reduce(
    (sum, i) => sum + i.unitPricePoisha * i.qty,
    0,
  );
  if (gross <= 0) return 1;
  return Math.min(1, order.subtotalPoisha / gross);
}

/** What the shop actually charged for one order line, after discounts. */
function itemRevenue(
  order: OrderDocument,
  item: OrderDocument['items'][number],
): number {
  return Math.round(item.unitPricePoisha * item.qty * discountScale(order));
}

function orderMargin(order: OrderDocument) {
  let revenuePoisha = 0;
  let coveredPoisha = 0;
  let costPoisha = 0;
  for (const item of order.items) {
    const revenue = itemRevenue(order, item);
    revenuePoisha += revenue;
    const buy = item.buyPricePoisha ?? 0;
    if (buy > 0) {
      coveredPoisha += revenue;
      costPoisha += buy * item.qty;
    }
  }
  return { revenuePoisha, coveredPoisha, costPoisha };
}

/**
 * The day the sale belongs to. A backdated order counts on the day the seller
 * says it happened; orders written before backdating existed fall back to the
 * row's own timestamp.
 */
function placedAt(order: OrderDocument): Date {
  return order.placedAt ?? (order as unknown as { createdAt: Date }).createdAt;
}

function startOfDay(date: Date): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly unanswered: UnansweredRepository,
  ) {}

  async summary(shopId: string) {
    const now = new Date();
    const windowStart = new Date(now.getTime() - 92 * DAY);
    const all = await this.orders.findSince(shopId, windowStart);
    const sales = all.filter(isSale);

    // ---- stat tiles --------------------------------------------------------
    const today = startOfDay(now);
    const todayOrders = sales.filter((o) => placedAt(o).getTime() >= today);

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const monthSales = sales.filter((o) => placedAt(o).getTime() >= monthStart);
    const prevMonthSales = sales.filter((o) => {
      const t = placedAt(o).getTime();
      return t >= prevMonthStart && t < monthStart;
    });
    const sum = (orders: OrderDocument[]) =>
      orders.reduce((s, o) => s + o.subtotalPoisha, 0);
    const monthPoisha = sum(monthSales);
    const prevMonthPoisha = sum(prevMonthSales);

    const codPending = all.filter(
      (o) => o.status === 'pending' || o.status === 'shipped',
    );

    // ---- weekly chart (last 8 weeks, split new/used) -----------------------
    const weeks: Array<{
      weekStart: string;
      newPoisha: number;
      usedPoisha: number;
    }> = [];
    const currentWeekStart = startOfDay(
      new Date(now.getTime() - ((now.getDay() + 7) % 7) * DAY),
    );
    for (let i = WEEKS_IN_CHART - 1; i >= 0; i--) {
      const start = currentWeekStart - i * 7 * DAY;
      const end = start + 7 * DAY;
      let newPoisha = 0;
      let usedPoisha = 0;
      for (const order of sales) {
        const t = placedAt(order).getTime();
        if (t < start || t >= end) continue;
        for (const item of order.items) {
          const revenue = itemRevenue(order, item);
          if (item.condition === 'pre-owned') usedPoisha += revenue;
          else newPoisha += revenue;
        }
      }
      weeks.push({
        weekStart: new Date(start).toISOString().slice(0, 10),
        newPoisha,
        usedPoisha,
      });
    }

    // ---- profit (only where a buy price is recorded) -----------------------
    const marginOf = (orders: OrderDocument[]) => {
      let revenuePoisha = 0;
      let coveredPoisha = 0;
      let costPoisha = 0;
      for (const order of orders) {
        const m = orderMargin(order);
        revenuePoisha += m.revenuePoisha;
        coveredPoisha += m.coveredPoisha;
        costPoisha += m.costPoisha;
      }
      const profitPoisha = coveredPoisha - costPoisha;
      return {
        revenuePoisha,
        coveredPoisha,
        costPoisha,
        profitPoisha,
        // Margin is on covered revenue only — never on the whole basket.
        marginPercent:
          coveredPoisha > 0
            ? Math.round((profitPoisha / coveredPoisha) * 100)
            : null,
        /** Share of revenue that has a cost recorded; 100 = complete data. */
        coveragePercent:
          revenuePoisha > 0
            ? Math.round((coveredPoisha / revenuePoisha) * 100)
            : 100,
      };
    };
    const monthMargin = marginOf(monthSales);
    const todayMargin = marginOf(todayOrders);

    // ---- best sellers ------------------------------------------------------
    const byProduct = new Map<
      string,
      {
        name: string;
        qty: number;
        revenuePoisha: number;
        coveredPoisha: number;
        costPoisha: number;
      }
    >();
    for (const order of sales) {
      for (const item of order.items) {
        const key = item.productId.toString();
        const entry = byProduct.get(key) ?? {
          name: item.name,
          qty: 0,
          revenuePoisha: 0,
          coveredPoisha: 0,
          costPoisha: 0,
        };
        const revenue = itemRevenue(order, item);
        entry.qty += item.qty;
        entry.revenuePoisha += revenue;
        const buy = item.buyPricePoisha ?? 0;
        if (buy > 0) {
          entry.coveredPoisha += revenue;
          entry.costPoisha += buy * item.qty;
        }
        byProduct.set(key, entry);
      }
    }
    const withMargin = [...byProduct.values()].map((p) => ({
      name: p.name,
      qty: p.qty,
      revenuePoisha: p.revenuePoisha,
      // null = no cost recorded, so profit is genuinely unknown here.
      profitPoisha: p.coveredPoisha > 0 ? p.coveredPoisha - p.costPoisha : null,
      marginPercent:
        p.coveredPoisha > 0
          ? Math.round(((p.coveredPoisha - p.costPoisha) / p.coveredPoisha) * 100)
          : null,
    }));
    const bestSellers = [...withMargin]
      .sort((a, b) => b.revenuePoisha - a.revenuePoisha)
      .slice(0, 5);
    /** Where the money is actually made — often not the best seller. */
    const mostProfitable = withMargin
      .filter((p) => p.profitPoisha !== null)
      .sort((a, b) => (b.profitPoisha ?? 0) - (a.profitPoisha ?? 0))
      .slice(0, 5);

    return {
      tiles: {
        todayPoisha: sum(todayOrders),
        todayOrders: todayOrders.length,
        monthPoisha,
        monthOrders: monthSales.length,
        monthDeltaPercent:
          prevMonthPoisha > 0
            ? Math.round(((monthPoisha - prevMonthPoisha) / prevMonthPoisha) * 100)
            : null,
        monthReturns: all.filter(
          (o) => o.status === 'returned' && placedAt(o).getTime() >= monthStart,
        ).length,
        codPendingPoisha: codPending.reduce((s, o) => s + o.codDuePoisha, 0),
        codPendingCount: codPending.length,
      },
      profit: { today: todayMargin, month: monthMargin },
      weeks,
      bestSellers,
      mostProfitable,
      unanswered: await this.unanswered.top(
        shopId,
        new Date(now.getTime() - 30 * DAY),
      ),
    };
  }
}
