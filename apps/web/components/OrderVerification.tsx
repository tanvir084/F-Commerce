'use client';

import { useState } from 'react';
import { storefrontStrings, takaIn } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

interface Props {
  shopSlug: string;
  orderId: string;
  phone: string;
  otpRequired: boolean;
  advanceRequiredPoisha: number;
  advancePayment?: {
    bkash: string | null;
    nagad: string | null;
    instructions: string | null;
  } | null;
  lang: ThemeLang;
  accent: string;
  accentText: string;
}

/**
 * RTO shield, buyer side. Shown on the confirmation screen only for orders
 * the shop's rule flagged. It asks for a code and/or an advance and never
 * explains why — a buyer who is asked just sees "one more step".
 */
export function OrderVerification({
  shopSlug,
  orderId,
  phone,
  otpRequired,
  advanceRequiredPoisha,
  advancePayment,
  lang,
  accent,
  accentText,
}: Props) {
  const S = storefrontStrings(lang);
  const [code, setCode] = useState('');
  const [otpDone, setOtpDone] = useState(!otpRequired);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [method, setMethod] = useState<'bkash' | 'nagad'>(
    advancePayment?.bkash ? 'bkash' : 'nagad',
  );
  const [trxId, setTrxId] = useState('');
  const [advanceDone, setAdvanceDone] = useState(advanceRequiredPoisha <= 0);

  const post = (path: string, body: unknown) =>
    fetch(`${API_URL}/public/shops/${shopSlug}/orders/${orderId}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  async function verify() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await post('verify-otp', { phone, code: code.trim() });
      if (res.status === 401) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setError(
          (body.message ?? '').includes('expired') ? S.verifyExpired : S.verifyWrongCode,
        );
        return;
      }
      if (!res.ok) {
        setError(S.orderFailed);
        return;
      }
      setOtpDone(true);
    } catch {
      setError(S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      const res = await post('resend-otp', { phone });
      setNotice(res.ok ? S.verifyResent : S.tooManyRequests);
    } catch {
      setError(S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  async function claimAdvance() {
    setBusy(true);
    setError(null);
    try {
      const res = await post('advance', { phone, method, trxId: trxId.trim() });
      if (!res.ok) {
        setError(S.orderFailed);
        return;
      }
      setAdvanceDone(true);
    } catch {
      setError(S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  if (otpDone && advanceDone) {
    return (
      <div className="mt-4 rounded-xl border border-green-300 bg-white px-4 py-3 text-[13px] font-semibold text-green-800">
        {otpRequired ? S.verifyDone : S.verifyAdvanceDone}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-4 text-left">
      <p className="text-[14px] font-bold text-amber-900">{S.verifyTitle}</p>

      {!otpDone && (
        <div className="mt-2">
          <p className="text-[12px] leading-5 text-amber-900/80">{S.verifyOtpBody}</p>
          <label className="mt-3 block">
            <span className="text-xs font-semibold text-slate-600">{S.verifyCodeLabel}</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.4em] outline-none focus:border-amber-500"
            />
          </label>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              disabled={busy || code.length !== 6}
              onClick={verify}
              className="rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
              style={{ background: accent, color: accentText }}
            >
              {busy ? S.verifying : S.verifyButton}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resend}
              className="text-[12px] font-semibold text-slate-600 underline disabled:opacity-50"
            >
              {S.verifyResend}
            </button>
          </div>
        </div>
      )}

      {otpDone && !advanceDone && (
        <div className="mt-2">
          <p className="text-[12px] leading-5 text-amber-900/80">
            {S.verifyAdvanceBody(takaIn(lang, advanceRequiredPoisha))}
          </p>
          <div className="mt-2 flex flex-col gap-1 text-[13px]">
            {advancePayment?.bkash && (
              <span className="font-semibold text-pink-700">bKash: {advancePayment.bkash}</span>
            )}
            {advancePayment?.nagad && (
              <span className="font-semibold text-orange-700">Nagad: {advancePayment.nagad}</span>
            )}
          </div>
          <div className="mt-3 flex gap-2">
            {(['bkash', 'nagad'] as const)
              .filter((m) => advancePayment?.[m])
              .map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize ${
                    method === m
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
          </div>
          <label className="mt-3 block">
            <span className="text-xs font-semibold text-slate-600">{S.verifyTrxLabel}</span>
            <input
              value={trxId}
              onChange={(e) => setTrxId(e.target.value.toUpperCase())}
              placeholder={S.verifyTrxPlaceholder}
              maxLength={40}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-amber-500"
            />
          </label>
          <button
            type="button"
            disabled={busy || trxId.trim().length < 6}
            onClick={claimAdvance}
            className="mt-3 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
            style={{ background: accent, color: accentText }}
          >
            {busy ? S.verifying : S.verifyAdvanceButton}
          </button>
        </div>
      )}

      {error && <p className="mt-3 text-[12px] font-semibold text-red-700">{error}</p>}
      {notice && <p className="mt-3 text-[12px] font-semibold text-green-700">{notice}</p>}
    </div>
  );
}
