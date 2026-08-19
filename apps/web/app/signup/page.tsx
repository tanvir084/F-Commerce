'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api, setToken, ApiError } from '@/lib/api';
import type { AuthResult } from '@/lib/types';

const field =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

export default function SignupPage() {
  const { t } = useT();
  const router = useRouter();
  const [form, setForm] = useState({
    email: '',
    password: '',
    shopNameBn: '',
    shopNameEn: '',
    contactPhone: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api<AuthResult>('/auth/signup', {
        method: 'POST',
        body: form,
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
    <main className="flex min-h-screen items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
      >
        <h1 className="text-2xl font-bold">{t('Create your shop')}</h1>
        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t('Shop name (Bengali)')}</span>
          <input
            required
            value={form.shopNameBn}
            onChange={(e) => set('shopNameBn', e.target.value)}
            placeholder="টেক মহল"
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t('Shop name (English)')}</span>
          <input
            required
            value={form.shopNameEn}
            onChange={(e) => set('shopNameEn', e.target.value)}
            placeholder="Tech Mohol"
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t('Contact phone')}</span>
          <input
            required
            value={form.contactPhone}
            onChange={(e) => set('contactPhone', e.target.value)}
            placeholder="01XXXXXXXXX"
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t('Email')}</span>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t('Password (8+ characters)')}</span>
          <input
            type="password"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => set('password', e.target.value)}
            className={field}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? t('Creating…') : t('Sign up')}
        </button>
        <p className="text-center text-sm text-gray-600">
          {t('Already have a shop?')}{' '}
          <Link href="/login" className="font-medium text-blue-600 hover:underline">
            {t('Log in')}
          </Link>
        </p>
      </form>
    </main>
  );
}
