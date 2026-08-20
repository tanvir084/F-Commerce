import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface Attempts {
  count: number;
  firstAt: number;
  blockedUntil: number;
}

const WINDOW_MS = 15 * 60_000; // failures older than this are forgotten
const BLOCK_MS = 15 * 60_000; // cooldown once the limit is hit

/**
 * Brute-force protection for login: N failed attempts for the same
 * email+IP trigger a cooldown. In-memory (single instance today); swap for
 * a shared store when the API runs multi-instance.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly attempts = new Map<string, Attempts>();
  private readonly max: number;

  constructor(config: ConfigService) {
    this.max = Number(config.get('LOGIN_MAX_ATTEMPTS') ?? 5);
  }

  private key(email: string, ip: string) {
    return `${email.toLowerCase()}:${ip}`;
  }

  /** Seconds left in the cooldown, or 0 when the caller may try again. */
  blockedFor(email: string, ip: string): number {
    const entry = this.attempts.get(this.key(email, ip));
    if (!entry || entry.blockedUntil <= Date.now()) return 0;
    return Math.ceil((entry.blockedUntil - Date.now()) / 1000);
  }

  recordFailure(email: string, ip: string) {
    const key = this.key(email, ip);
    const now = Date.now();
    const entry = this.attempts.get(key);

    if (!entry || now - entry.firstAt > WINDOW_MS) {
      this.attempts.set(key, { count: 1, firstAt: now, blockedUntil: 0 });
      return;
    }
    entry.count += 1;
    if (entry.count >= this.max) {
      entry.blockedUntil = now + BLOCK_MS;
      entry.count = 0;
      entry.firstAt = now;
    }
    this.attempts.set(key, entry);

    if (this.attempts.size > 10_000) this.prune(now);
  }

  recordSuccess(email: string, ip: string) {
    this.attempts.delete(this.key(email, ip));
  }

  private prune(now: number) {
    for (const [key, entry] of this.attempts) {
      if (entry.blockedUntil <= now && now - entry.firstAt > WINDOW_MS) {
        this.attempts.delete(key);
      }
    }
  }
}
