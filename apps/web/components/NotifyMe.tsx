'use client';

import { useState } from 'react';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Out-of-stock capture: a phone number, no account, no login. */
export function NotifyMe({
  shopSlug,
  productId,
  lang,
  accent,
  accentText,
}: {
  shopSlug: string;
  productId: string;
  lang: ThemeLang;
  accent: string;
  accentText: string;
}) {
  const S = storefrontStrings(lang);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!/^01\d{9}$/.test(phone.trim())) return setError(S.phoneInvalid);

    setBusy(true);
    try {
      const res = await fetch(
        `${API_URL}/public/shops/${encodeURIComponent(shopSlug)}/products/${productId}/notify-me`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: phone.trim(),
            ...(name.trim() ? { name: name.trim() } : {}),
          }),
        },
      );
      if (!res.ok) {
        setError(res.status === 429 ? S.tooManyRequests : S.orderFailed);
        return;
      }
      setDone(true);
    } catch {
      setError(S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="rounded-xl bg-green-50 px-4 py-3 text-center text-[13px] font-semibold text-green-800">
        {S.notifySaved}
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-bold">{S.notifyTitle}</p>
      <p className="mt-0.5 text-[12px] leading-4 text-slate-500">{S.notifyBody}</p>
      <div className="mt-3 flex flex-col gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={S.yourName}
          maxLength={120}
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
        />
        <div className="flex gap-2">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="01XXXXXXXXX"
            maxLength={11}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="flex-none rounded-xl px-4 text-sm font-bold disabled:opacity-60"
            style={{ background: accent, color: accentText }}
          >
            {S.notifyButton}
          </button>
        </div>
        {error && <p className="text-[12px] font-medium text-red-600">{error}</p>}
      </div>
    </div>
  );
}
