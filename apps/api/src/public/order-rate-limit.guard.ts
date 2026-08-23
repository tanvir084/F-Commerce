import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  mixin,
  Type,
} from '@nestjs/common';
import { Request } from 'express';

const WINDOW_MS = 60_000;

/**
 * In-memory rate limit for public buyer actions: N per minute per shop slug +
 * client IP. Each action gets its OWN bucket, so checking a coupon code can
 * never use up a buyer's ability to actually place the order.
 *
 * Single-instance by design (see the API README); swap for a shared store if
 * the API ever runs multi-instance.
 */
export function PublicRateLimit(
  bucket: string,
  defaultMax: number,
  envKey?: string,
): Type<CanActivate> {
  @Injectable()
  class PublicRateLimitGuard implements CanActivate {
    private readonly hits = new Map<string, number[]>();
    /** Busy shops can raise the ceiling without a code change. */
    private readonly max = envKey
      ? (Number(process.env[envKey]) || defaultMax)
      : defaultMax;

    canActivate(context: ExecutionContext): boolean {
      const req = context.switchToHttp().getRequest<Request>();
      const slug = (req.params.slug ?? 'unknown').toString();
      const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
      const key = `${bucket}:${slug}:${ip}`;

      const now = Date.now();
      const recent = (this.hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
      if (recent.length >= this.max) {
        throw new HttpException(
          'Too many requests — try again in a minute',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      recent.push(now);
      this.hits.set(key, recent);

      if (this.hits.size > 5000) {
        for (const [k, times] of this.hits) {
          if (times.every((t) => now - t >= WINDOW_MS)) this.hits.delete(k);
        }
      }
      return true;
    }
  }
  return mixin(PublicRateLimitGuard);
}

/** Placing an order is rare and deliberate. */
export const OrderRateLimitGuard = PublicRateLimit(
  'orders',
  5,
  'PUBLIC_ORDER_RATE_LIMIT',
);
/** Typing a coupon code is fiddly — allow more attempts. */
export const CouponRateLimitGuard = PublicRateLimit(
  'coupons',
  20,
  'PUBLIC_COUPON_RATE_LIMIT',
);
/** Restock requests: a handful per product page visit is plenty. */
export const NotifyRateLimitGuard = PublicRateLimit(
  'notify',
  10,
  'PUBLIC_NOTIFY_RATE_LIMIT',
);
/** Writing a review is a once-per-purchase act. */
export const ReviewRateLimitGuard = PublicRateLimit(
  'reviews',
  5,
  'PUBLIC_REVIEW_RATE_LIMIT',
);
/** OTP entry and resend: generous for fat fingers, tight enough to stop guessing. */
export const VerifyRateLimitGuard = PublicRateLimit(
  'verify',
  15,
  'PUBLIC_VERIFY_RATE_LIMIT',
);
