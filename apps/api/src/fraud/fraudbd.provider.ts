import { Injectable, Logger } from '@nestjs/common';
import {
  ExternalFraudProvider,
  ExternalFraudReport,
} from './fraud-provider.interface';

const ENDPOINT = 'https://fraudbd.com/api/check-courier-info';
const TIMEOUT_MS = 5_000;

/** Documented response shape (fraudbd.com/api-documentation). */
interface FraudBdResponse {
  status: boolean;
  data?: {
    Summaries?: Record<
      string,
      { total?: number; success?: number; cancel?: number }
    >;
    totalSummary?: { total?: number; success?: number; cancel?: number };
  };
}

/**
 * Fraud BD aggregates a phone number's delivery history across Steadfast,
 * Pathao, RedX and others — so a buyer who refused six of eight parcels at
 * OTHER shops is flagged on their very first order here.
 *
 * FRAUD_PROVIDER=fraudbd + FRAUD_BD_API_KEY. Every failure path returns null:
 * an outage at a third party must never block a buyer from ordering.
 */
@Injectable()
export class FraudBdProvider implements ExternalFraudProvider {
  readonly name = 'fraudbd';
  private readonly logger = new Logger(FraudBdProvider.name);

  constructor(private readonly apiKey: string) {}

  async check(phone: string): Promise<ExternalFraudReport | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          api_key: this.apiKey,
        },
        body: JSON.stringify({ phone_number: phone }),
        signal: controller.signal,
      });
      if (!res.ok) {
        this.logger.warn(`Fraud BD returned HTTP ${res.status}`);
        return null;
      }
      const body = (await res.json()) as FraudBdResponse;
      const total = body.data?.totalSummary;
      if (!body.status || !total) return null;

      const couriers = Object.entries(body.data?.Summaries ?? {})
        .map(([courier, s]) => ({
          courier,
          total: toInt(s.total),
          delivered: toInt(s.success),
          returned: toInt(s.cancel),
        }))
        .filter((c) => c.total > 0);

      return {
        provider: this.name,
        totalParcels: toInt(total.total),
        delivered: toInt(total.success),
        returned: toInt(total.cancel),
        couriers,
      };
    } catch (err) {
      // Timeouts, DNS, malformed JSON — all the same to the caller.
      this.logger.warn(`Fraud BD lookup failed: ${(err as Error).message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

function toInt(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
