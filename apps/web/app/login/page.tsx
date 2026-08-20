'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api, setToken, ApiError } from '@/lib/api';
import type { AuthResult } from '@/lib/types';
import {
  ChatIcon,
  PackageIcon,
  PaletteIcon,
  ShieldCheckIcon,
} from '@/components/icons';

const field =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none';

export default function LoginPage() {
  const { t } = useT();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api<AuthResult>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setToken(result.token);
      router.push('/dashboard/products');
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not reach the API'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen">
      {/* Brand panel */}
      <aside className="hidden flex-1 flex-col justify-between bg-slate-950 p-10 text-white lg:flex">
        <Link href="/" className="flex items-center gap-3">
          <span className="font-grotesk flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-lg font-bold text-slate-900">
            F
          </span>
          <span className="font-grotesk font-bold">F-commerce OS</span>
        </Link>
        <div>
          <h2 className="font-grotesk max-w-md text-3xl font-bold leading-snug">
            আপনার online দোকান —{' '}
            <span className="text-amber-400">catalogue থেকে courier</span> পর্যন্ত
          </h2>
          <ul className="mt-6 flex flex-col gap-3 text-sm text-slate-300">
            {[
              { Icon: PaletteIcon, text: 'Storefront + buyer order page' },
              { Icon: ShieldCheckIcon, text: 'QR verification trust layer' },
              { Icon: ChatIcon, text: 'AI inbox assistant ও post generator' },
              { Icon: PackageIcon, text: 'COD হিসাব, fraud check, courier booking' },
            ].map(({ Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <Icon size={16} stroke="#fbbf24" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-600">
          Built for Bangladeshi online sellers
        </p>
      </aside>

      {/* Form */}
      <div className="flex flex-1 items-center justify-center bg-slate-50 p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <Link href="/" className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span className="font-grotesk flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-base font-bold text-slate-900">
              F
            </span>
            <span className="font-grotesk font-bold">F-commerce OS</span>
          </Link>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <h1 className="font-grotesk text-2xl font-bold">{t('Log in')}</h1>
            <p className="mt-1 text-sm text-slate-500">আবার স্বাগতম — দোকানে ফিরে যান</p>

            {error && (
              <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            )}

            <label className="mt-5 block">
              <span className="mb-1 block text-sm font-medium">{t('Email')}</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-medium">{t('Password')}</span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={field}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="mt-6 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? t('Logging in…') : t('Log in')}
            </button>
          </div>

          <p className="mt-5 text-center text-sm text-slate-600">
            {t('New here?')}{' '}
            <Link href="/signup" className="font-semibold text-blue-600 hover:underline">
              {t('Create your shop')}
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
