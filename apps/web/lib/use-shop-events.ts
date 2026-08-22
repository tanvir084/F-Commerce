'use client';

import { useEffect, useRef } from 'react';
import { api, getToken } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const RETRY_MS = 5_000;

export type ShopEventType = 'ready' | 'order.created' | 'order.updated' | 'review.created';

/**
 * Subscribes the dashboard to its shop's event stream. The event is only a
 * nudge — the caller refetches — so a missed message can never leave the UI
 * showing something wrong, it just delays it until the next event or poll.
 *
 * EventSource puts its token in the URL, so the stream never carries the real
 * seller JWT: each connection first swaps it (sent in a normal header) for a
 * 60-second stream-only token via /events/token. That also means the browser's
 * built-in reconnect would replay an expired URL — so reconnection is handled
 * here, with a fresh token every time.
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
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const scheduleRetry = () => {
      if (stopped || retry) return;
      retry = setTimeout(() => {
        retry = null;
        void connect();
      }, RETRY_MS);
    };

    const connect = async () => {
      if (stopped || !getToken()) return;
      let streamToken: string;
      try {
        ({ token: streamToken } = await api<{ token: string }>('/events/token'));
      } catch {
        scheduleRetry(); // API restarting or offline — try again shortly
        return;
      }
      if (stopped) return;

      source = new EventSource(
        `${API_URL}/events/stream?token=${encodeURIComponent(streamToken)}`,
      );
      source.onmessage = (message) => {
        try {
          const payload = JSON.parse(message.data) as { type?: ShopEventType };
          if (payload.type) handler.current(payload.type);
        } catch {
          /* a malformed frame is not worth breaking the stream over */
        }
      };
      source.onerror = () => {
        // Don't let the browser retry the (soon-expired) URL — reconnect
        // ourselves with a fresh token.
        source?.close();
        source = null;
        scheduleRetry();
      };
    };

    void connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      source?.close();
    };
  }, [enabled]);
}
