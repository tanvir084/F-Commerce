'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CustomerApiError,
  customerApi,
  setCustomerToken,
} from '@/lib/customer-api';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';

type Mode = 'login' | 'register' | 'otp';

interface Props {
  slug: string;
  lang: ThemeLang;
  accent: string;
  accentText: string;
  otpEnabled: boolean;
}

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500';

export function CustomerAuth({ slug, lang, accent, accentText, otpEnabled }: Props) {
  const S = storefrontStrings(lang);
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [form, setForm] = useState({ name: '', phone: '', password: '', code: '' });
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof CustomerApiError ? err.message : S.orderFailed);
    } finally {
      setBusy(false);
    }
  }

  const done = (token: string) => {
    setCustomerToken(slug, token);
    router.push(`/s/${slug}/orders`);
  };

  const submit = () =>
    run(async () => {
      if (mode === 'register') {
        const res = await customerApi<{ token: string }>(slug, '/register', {
          method: 'POST',
          body: { name: form.name, phone: form.phone, password: form.password },
          auth: false,
        });
        done(res.token);
        return;
      }
      if (mode === 'login') {
        const res = await customerApi<{ token: string }>(slug, '/login', {
          method: 'POST',
          body: { phone: form.phone, password: form.password },
          auth: false,
        });
        done(res.token);
        return;
      }
      // OTP
      if (!codeSent) {
        await customerApi(slug, '/otp/request', {
          method: 'POST',
          body: { phone: form.phone },
          auth: false,
        });
        setCodeSent(true);
        return;
      }
      const res = await customerApi<{ token: string }>(slug, '/otp/verify', {
        method: 'POST',
        body: { phone: form.phone, code: form.code, name: form.name || undefined },
        auth: false,
      });
      done(res.token);
    });

  const tabs: Array<[Mode, string]> = [
    ['login', S.logIn],
    ['register', S.createAccount],
    ...(otpEnabled ? ([['otp', S.otpLogin]] as Array<[Mode, string]>) : []),
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex overflow-hidden rounded-xl border border-slate-200 text-sm font-semibold">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            onClick={() => {
              setMode(value);
              setError(null);
              setCodeSent(false);
            }}
            className="flex-1 px-3 py-2.5"
            style={
              mode === value
                ? { background: accent, color: accentText }
                : { background: '#ffffff', color: '#64748b' }
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {(mode === 'register' || (mode === 'otp' && codeSent)) && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-500">{S.yourName}</span>
            <input
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              maxLength={120}
              className={inputCls}
            />
          </label>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">{S.phoneLabel}</span>
          <input
            value={form.phone}
            onChange={(e) => set({ phone: e.target.value.replace(/[^\d]/g, '') })}
            inputMode="numeric"
            placeholder="01XXXXXXXXX"
            maxLength={11}
            disabled={mode === 'otp' && codeSent}
            className={inputCls}
          />
        </label>

        {mode !== 'otp' && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-500">{S.passwordLabel}</span>
            <input
              type="password"
              value={form.password}
              onChange={(e) => set({ password: e.target.value })}
              maxLength={72}
              className={inputCls}
            />
          </label>
        )}

        {mode === 'otp' && codeSent && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-500">{S.otpCode}</span>
            <input
              value={form.code}
              onChange={(e) => set({ code: e.target.value.replace(/[^\d]/g, '') })}
              inputMode="numeric"
              maxLength={6}
              placeholder="------"
              className={`${inputCls} tracking-[0.4em]`}
            />
          </label>
        )}

        {error && (
          <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="rounded-xl px-4 py-3 text-sm font-bold shadow-md disabled:opacity-60"
          style={{ background: accent, color: accentText }}
        >
          {busy
            ? S.placing
            : mode === 'register'
              ? S.createAccount
              : mode === 'otp'
                ? codeSent
                  ? S.verifyCode
                  : S.sendCode
                : S.logIn}
        </button>

        <p className="text-center text-[11px] leading-4 text-slate-400">{S.accountNote}</p>
      </div>
    </section>
  );
}
