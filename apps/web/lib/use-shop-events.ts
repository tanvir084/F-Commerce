'use client';

import { useEffect, useRef } from 'react';
import { getToken } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export type ShopEventType = 'ready' | 'order.created' | 'order.updated' | 'review.created';

/**
 * Subscribes the dashboard to its shop's event stream. The event is only a
 * nudge — the caller refetches — so a missed message can never leave the UI
 * showing something wrong, it just delays it until the next event or poll.
 *
 * EventSource reconnects on its own after a dropped connection, which is why
 * there is no retry logic here.
 */
export function useShopEvents(
  onEvent: (type: ShopEventType) => void,
  enabled = true,
) {
  // Kept in a ref so a new callback identity never tears down the stream.
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    const token = getToken();
    if (!token) return;

    const source = new EventSource(
      `${API_URL}/events/stream?token=${encodeURIComponent(token)}`,
    );

    source.onmessage = (message) => {
      try {
        const payload = JSON.parse(message.data) as { type?: ShopEventType };
        if (payload.type) handler.current(payload.type);
      } catch {
        /* a malformed frame is not worth breaking the stream over */
      }
    };

    // On error the browser retries automatically; nothing to do but wait.
    return () => source.close();
  }, [enabled]);
}
