'use client';

import { useEffect, useState } from 'react';
import { nIn } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';

/** Live "ends in 2d 04:13:09" for flash sales. Renders nothing once over. */
export function Countdown({
  endsAt,
  lang,
  label,
  color,
}: {
  endsAt: string;
  lang: ThemeLang;
  label: string;
  color: string;
}) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const end = new Date(endsAt).getTime();
    if (Number.isNaN(end)) return;

    const tick = () => setRemaining(Math.max(0, end - Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  // null until the first client tick, so server and client markup agree.
  if (remaining === null || remaining <= 0) return null;

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => nIn(lang, String(n).padStart(2, '0'));

  return (
    <span
      className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums"
      style={{ color }}
    >
      {label}
      <span className="font-mono">
        {days > 0 && `${nIn(lang, days)}d `}
        {pad(hours)}:{pad(minutes)}:{pad(seconds)}
      </span>
    </span>
  );
}
