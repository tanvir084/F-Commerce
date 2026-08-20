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

function createdAt(order: OrderDocument): Date {
  return (order as unknown as { createdAt: Date }).createdAt;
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
    const todayOrders = sales.filter((o) => createdAt(o).getTime() >= today);

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const monthSales = sales.filter((o) => createdAt(o).getTime() >= monthStart);
    const prevMonthSales = sales.filter((o) => {
      const t = createdAt(o).getTime();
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
        const t = createdAt(order).getTime();
        if (t < start || t >= end) continue;
        for (const item of order.items) {
          const revenue = item.unitPricePoisha * item.qty;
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

    // ---- best sellers ------------------------------------------------------
    const byProduct = new Map<
      string,
      { name: string; qty: number; revenuePoisha: number }
    >();
    for (const order of sales) {
      for (const item of order.items) {
        const key = item.productId.toString();
        const entry = byProduct.get(key) ?? {
          name: item.name,
          qty: 0,
          revenuePoisha: 0,
        };
        entry.qty += item.qty;
        entry.revenuePoisha += item.unitPricePoisha * item.qty;
        byProduct.set(key, entry);
      }
    }
    const bestSellers = [...byProduct.values()]
      .sort((a, b) => b.revenuePoisha - a.revenuePoisha)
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
          (o) => o.status === 'returned' && createdAt(o).getTime() >= monthStart,
        ).length,
        codPendingPoisha: codPending.reduce((s, o) => s + o.codDuePoisha, 0),
        codPendingCount: codPending.length,
      },
      weeks,
      bestSellers,
      unanswered: await this.unanswered.top(
        shopId,
        new Date(now.getTime() - 30 * DAY),
      ),
    };
  }
}
