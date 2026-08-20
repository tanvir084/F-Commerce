'use client';

import { useEffect, useState } from 'react';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { CheckIcon } from '@/components/icons';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * base64url VAPID key → the bytes the Push API expects. Built on an explicit
 * ArrayBuffer because the DOM types require one (not SharedArrayBuffer).
 */
function urlBase64ToBytes(base64: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buffer;
}

type State = 'idle' | 'busy' | 'done' | 'denied' | 'unsupported';

/**
 * Buyer opt-in for free browser notifications: discounts, and updates on
 * their own order. Renders nothing unless the platform has push configured,
 * and never nags — one button, no auto-prompt on load.
 */
export function PushOptIn({
  shopSlug,
  publicKey,
  lang,
  accent,
  accentText,
}: {
  shopSlug: string;
  publicKey: string | null | undefined;
  lang: ThemeLang;
  accent: string;
  accentText: string;
}) {
  const S = storefrontStrings(lang);
  const [state, setState] = useState<State>('idle');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') setState('denied');
    // Already subscribed in this browser? Then say so instead of re-asking.
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setState('done');
      })
      .catch(() => undefined);
  }, []);

  if (!publicKey || state === 'unsupported') return null;

  async function subscribe() {
    setState('busy');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'idle');
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToBytes(publicKey!),
        }));

      const json = subscription.toJSON() as {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
        setState('idle');
        return;
      }

      const res = await fetch(
        `${API_URL}/public/shops/${encodeURIComponent(shopSlug)}/push/subscribe`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          }),
        },
      );
      setState(res.ok ? 'done' : 'idle');
    } catch {
      setState('idle');
    }
  }

  if (state === 'done') {
    return (
      <p className="flex items-center justify-center gap-1.5 rounded-xl bg-green-50 px-3 py-2 text-[12px] font-semibold text-green-800">
        <CheckIcon size={13} strokeWidth={3} stroke="#15803d" />
        {S.pushOn}
      </p>
    );
  }

  return (
    <button
      type="button"
      onClick={subscribe}
      disabled={state === 'busy' || state === 'denied'}
      className="w-full rounded-xl px-4 py-2.5 text-[13px] font-bold disabled:opacity-60"
      style={{ background: accent, color: accentText }}
    >
      {state === 'denied' ? S.pushBlocked : S.pushCta}
    </button>
  );
}
