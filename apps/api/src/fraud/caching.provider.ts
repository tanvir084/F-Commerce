import { Logger } from '@nestjs/common';
import {
  ExternalFraudProvider,
  ExternalFraudReport,
} from './fraud-provider.interface';

/** A phone's cross-courier history barely moves within a day. */
const HIT_TTL_MS = 6 * 60 * 60_000;
/**
 * A null answer is ambiguous — it means "no history" OR "the lookup failed".
 * Caching it for hours would silently disable the check after one outage, so
 * misses expire quickly.
 */
const MISS_TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 5_000;

interface Entry {
  /** The in-flight promise, so simultaneous checks share one API call. */
  result: Promise<ExternalFraudReport | null>;
  expiresAt: number;
}

/**
 * Wraps a fraud provider with a short-lived per-phone cache.
 *
 * Without it every shielded checkout costs one third-party round trip — up to
 * five seconds of buyer-facing latency, and a billable call — even when the
 * same phone ordered ten minutes ago. Caching the promise rather than the
 * value also collapses simultaneous lookups for one phone into a single call,
 * which is exactly what a double-submitted order produces.
 *
 * Deliberately in-memory: it is an optimisation, never a source of truth, and
 * losing it on restart costs one extra lookup per phone. (Same single-instance
 * caveat as the rate limiter — see the Week 8 note about a shared store.)
 */
export class CachingFraudProvider implements ExternalFraudProvider {
  readonly name: string;
  private readonly cache = new Map<string, Entry>();
  private readonly logger = new Logger(CachingFraudProvider.name);

  constructor(private readonly inner: ExternalFraudProvider) {
    // Callers surface this name in the dashboard; caching is invisible.
    this.name = inner.name;
  }

  check(phone: string): Promise<ExternalFraudReport | null> {
    const key = phone.trim();
    const now = Date.now();

    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > now) return hit.result;

    const result = this.inner
      .check(key)
      .then((report) => {
        // Re-stamp now that the answer's kind is known: a real report is
        // worth keeping, an empty one might just be an outage.
        const entry = this.cache.get(key);
        if (entry) {
          entry.expiresAt = Date.now() + (report ? HIT_TTL_MS : MISS_TTL_MS);
        }
        return report;
      })
      .catch((err: Error) => {
        // Never cache a rejection, and never let one escape: the shield
        // treats a null as "no external signal" and carries on.
        this.cache.delete(key);
        this.logger.warn(`Fraud lookup failed for a phone: ${err.message}`);
        return null;
      });

    this.cache.set(key, { result, expiresAt: now + MISS_TTL_MS });
    this.evictExpired(now);
    return result;
  }

  private evictExpired(now: number): void {
    if (this.cache.size <= MAX_ENTRIES) return;
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= now) this.cache.delete(key);
    }
  }
}
