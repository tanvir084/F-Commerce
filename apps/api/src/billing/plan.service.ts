import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  PLAN_LIMITS,
  ShopDocument,
  ShopPlan,
  TRIAL_DAYS,
} from '../schemas';
import { ShopRepository } from '../database/repositories/shop.repository';

/** What the dashboard needs to render plan state and limits. */
export interface PlanView {
  plan: ShopPlan;
  status: 'trial' | 'active' | 'expired';
  expiresAt: Date | null;
  daysLeft: number | null;
  limits: (typeof PLAN_LIMITS)[ShopPlan];
  ai: { allowed: boolean; quota: number; used: number; remaining: number };
  readOnly: boolean;
}

export function addDays(from: Date, days: number): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d;
}

@Injectable()
export class PlanService {
  constructor(private readonly shops: ShopRepository) {}

  /** Expiry with a grandfather clause: no date set = never expires. */
  private isExpired(shop: ShopDocument): boolean {
    if (!shop.planExpiresAt) return false;
    return shop.planExpiresAt.getTime() < Date.now();
  }

  private quotaFor(shop: ShopDocument): number {
    return shop.aiQuotaOverride ?? PLAN_LIMITS[shop.plan].aiMonthlyQuota;
  }

  /** Usage resets on a rolling 30-day period, started lazily on first use. */
  private usedThisPeriod(shop: ShopDocument): number {
    if (!shop.aiPeriodStart) return shop.aiUsedThisPeriod ?? 0;
    const periodEnd = addDays(shop.aiPeriodStart, 30).getTime();
    return periodEnd < Date.now() ? 0 : (shop.aiUsedThisPeriod ?? 0);
  }

  view(shop: ShopDocument): PlanView {
    const expired = this.isExpired(shop);
    const limits = PLAN_LIMITS[shop.plan];
    const quota = this.quotaFor(shop);
    const used = this.usedThisPeriod(shop);
    return {
      plan: shop.plan,
      status: expired ? 'expired' : shop.planStatus === 'trial' ? 'trial' : 'active',
      expiresAt: shop.planExpiresAt ?? null,
      daysLeft: shop.planExpiresAt
        ? Math.max(
            0,
            Math.ceil((shop.planExpiresAt.getTime() - Date.now()) / 86_400_000),
          )
        : null,
      limits,
      ai: {
        allowed: limits.ai && !expired,
        quota,
        used,
        remaining: Math.max(0, quota - used),
      },
      readOnly: expired,
    };
  }

  async requireShop(shopId: string): Promise<ShopDocument> {
    const shop = await this.shops.findById(shopId);
    if (!shop) throw new BadRequestException('Shop not found');
    return shop;
  }

  /** Throws unless the shop may use an AI feature right now. */
  async assertAiAllowed(shopId: string): Promise<void> {
    const shop = await this.requireShop(shopId);
    const view = this.view(shop);
    if (view.readOnly) {
      throw new ForbiddenException(
        'Your subscription has expired — renew to keep using the AI tools',
      );
    }
    if (!view.ai.allowed) {
      throw new ForbiddenException(
        'AI tools are part of the Pro plan — upgrade to use them',
      );
    }
    if (view.ai.remaining <= 0) {
      throw new ForbiddenException(
        'This month\'s AI usage limit is reached — it resets next period',
      );
    }
  }

  /** Counts one AI call, rolling the period over when it has lapsed. */
  async recordAiUse(shopId: string): Promise<void> {
    const shop = await this.requireShop(shopId);
    const periodLapsed =
      !shop.aiPeriodStart ||
      addDays(shop.aiPeriodStart, 30).getTime() < Date.now();
    await this.shops.updateById(shopId, {
      aiUsedThisPeriod: periodLapsed ? 1 : (shop.aiUsedThisPeriod ?? 0) + 1,
      ...(periodLapsed ? { aiPeriodStart: new Date() } : {}),
    });
  }

  /** Feature gates that are not AI (courier booking, catalogue size). */
  async assertFeature(
    shopId: string,
    feature: 'courierBooking',
  ): Promise<void> {
    const shop = await this.requireShop(shopId);
    const view = this.view(shop);
    if (view.readOnly) {
      throw new ForbiddenException('Your subscription has expired — renew to continue');
    }
    if (!view.limits[feature]) {
      throw new ForbiddenException(
        'Courier booking is not available on the Free plan — upgrade to continue',
      );
    }
  }

  async assertCanAddProduct(shopId: string, currentCount: number): Promise<void> {
    const shop = await this.requireShop(shopId);
    const view = this.view(shop);
    if (view.readOnly) {
      throw new ForbiddenException('Your subscription has expired — renew to continue');
    }
    if (currentCount >= view.limits.maxProducts) {
      throw new ForbiddenException(
        `The ${shop.plan} plan allows ${view.limits.maxProducts} products — upgrade to add more`,
      );
    }
  }

  /** Approving a payment extends (or starts) the paid period. */
  async applyPaidMonths(shopId: string, plan: ShopPlan, months: number) {
    const shop = await this.requireShop(shopId);
    const base =
      shop.planExpiresAt && shop.planExpiresAt.getTime() > Date.now()
        ? shop.planExpiresAt
        : new Date();
    return this.shops.updateById(shopId, {
      plan,
      planStatus: 'active',
      planExpiresAt: addDays(base, months * 30),
    });
  }

  /** New shops start on a full-featured trial. */
  static trialDefaults() {
    return {
      plan: 'pro' as ShopPlan,
      planStatus: 'trial' as const,
      planExpiresAt: addDays(new Date(), TRIAL_DAYS),
    };
  }
}
