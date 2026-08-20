import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;

/**
 * In-memory rate limit for the public order endpoint: 5 requests per minute
 * per shop slug + client IP. Enough to stop casual spam without a datastore;
 * swap for a shared store if the api ever runs multi-instance.
 */
@Injectable()
export class OrderRateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const slug = (req.params.slug ?? 'unknown').toString();
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const key = `${slug}:${ip}`;

    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) {
      throw new HttpException(
        'Too many order requests — try again in a minute',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    this.hits.set(key, recent);

    // Opportunistic cleanup so the map never grows unbounded.
    if (this.hits.size > 5000) {
      for (const [k, times] of this.hits) {
        if (times.every((t) => now - t >= WINDOW_MS)) this.hits.delete(k);
      }
    }
    return true;
  }
}
