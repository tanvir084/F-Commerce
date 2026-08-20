import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

/** Keys Mongo would treat as operators if they reached a query. */
const isDangerousKey = (key: string) => key.startsWith('$') || key.includes('.');

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (isDangerousKey(key)) continue; // drop, never pass through
    out[key] = scrub(val, depth + 1);
  }
  return out;
}

/**
 * Strips Mongo operator keys ($gt, $ne, dotted paths) from request bodies.
 * DTO validation already rejects most of this; the middleware is the belt to
 * that suspenders — anything reaching a repository is plain data.
 * (Express 5 exposes req.query as a getter, so only the body is rewritten;
 * every query param goes through a validated DTO.)
 */
@Injectable()
export class SanitizeMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    if (req.body && typeof req.body === 'object') {
      req.body = scrub(req.body) as Request['body'];
    }
    next();
  }
}
