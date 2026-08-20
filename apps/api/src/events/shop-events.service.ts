import { Injectable, Logger } from '@nestjs/common';

export type ShopEventType = 'order.created' | 'order.updated' | 'review.created';

export interface ShopEvent {
  type: ShopEventType;
  shopId: string;
  /** Small payload only — the client refetches for detail. */
  data?: Record<string, unknown>;
  at: string;
}

type Listener = (event: ShopEvent) => void;

/**
 * In-process pub/sub for one shop's dashboard. Deliberately tiny: the event
 * carries no order detail, it is only a nudge for the dashboard to refetch.
 * That keeps it correct if a client misses one, and keeps buyer data out of
 * a long-lived stream.
 *
 * Single-instance, like the rate limiters. Multi-instance would need Redis
 * pub/sub behind this same interface.
 */
@Injectable()
export class ShopEventsService {
  private readonly logger = new Logger('ShopEvents');
  private readonly listeners = new Map<string, Set<Listener>>();

  subscribe(shopId: string, listener: Listener): () => void {
    const set = this.listeners.get(shopId) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(shopId, set);

    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(shopId);
    };
  }

  emit(shopId: string, type: ShopEventType, data?: Record<string, unknown>) {
    const set = this.listeners.get(shopId);
    if (!set?.size) return;

    const event: ShopEvent = {
      type,
      shopId,
      data,
      at: new Date().toISOString(),
    };
    for (const listener of set) {
      // One broken stream must never break the others.
      try {
        listener(event);
      } catch (err) {
        this.logger.warn(`Listener failed: ${(err as Error).message}`);
      }
    }
  }

  /** Open streams, for diagnostics. */
  listenerCount(shopId: string): number {
    return this.listeners.get(shopId)?.size ?? 0;
  }
}
