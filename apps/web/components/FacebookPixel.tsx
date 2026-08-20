'use client';

import Script from 'next/script';
import { useEffect } from 'react';

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { queue?: unknown[] };
  }
}

/** Fire a Pixel event if — and only if — the shop configured a pixel. */
export function trackPixel(event: string, params?: Record<string, unknown>) {
  if (typeof window === 'undefined' || !window.fbq) return;
  window.fbq('track', event, params);
}

/**
 * Per-shop Facebook Pixel. Loaded only for shops that set an id, so a shop
 * without one ships zero third-party JavaScript — which matters on the cheap
 * Android phones and mobile data these storefronts are read on.
 */
export function FacebookPixel({
  pixelId,
  event,
  params,
}: {
  pixelId: string | null | undefined;
  /** Extra event beyond PageView, e.g. ViewContent on a product page. */
  event?: string;
  params?: Record<string, unknown>;
}) {
  useEffect(() => {
    if (!pixelId || !event) return;
    // The base snippet queues calls made before the library finishes loading.
    trackPixel(event, params);
    // params is a fresh object each render; the id + event identify the hit.
  }, [pixelId, event]);

  if (!pixelId) return null;

  return (
    <Script id={`fb-pixel-${pixelId}`} strategy="afterInteractive">
      {`!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window,document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${pixelId}');
fbq('track', 'PageView');`}
    </Script>
  );
}
