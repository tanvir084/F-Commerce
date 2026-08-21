'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api';
import { useFeatures } from '@/lib/shop-features';

interface HookStyle {
  category: string;
  style: string;
}

interface Profile {
  voice: string | null;
  forbiddenWords: string[];
  englishTerms: string[];
  footerTemplate: string | null;
  hashtagRules: string | null;
  usedDisclosure: string | null;
  hookStyles: HookStyle[];
}

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-sm font-medium';
const hint = 'mt-1 block text-xs text-gray-500';

export default function StyleProfilePage() {
  const { t } = useT();
  const features = useFeatures();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [forbidden, setForbidden] = useState('');
  const [english, setEnglish] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Profile>('/style-profile')
      .then((p) => {
        setProfile(p);
        setForbidden(p.forbiddenWords.join(', '));
        setEnglish(p.englishTerms.join(', '));
      })
      .catch(() => setError(t('Could not load the style profile')));
  }, []);

  if (!profile) {
    return error ? (
      <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
    ) : (
      <p className="py-12 text-center text-sm text-gray-500">Loading…</p>
    );
  }

  function setHook(index: number, key: keyof HookStyle, value: string) {
    setProfile((p) =>
      p
        ? {
            ...p,
            hookStyles: p.hookStyles.map((h, i) =>
              i === index ? { ...h, [key]: value } : h,
            ),
          }
        : p,
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setError(null);
    setBusy(true);
    const csv = (s: string) =>
      s.split(',').map((w) => w.trim()).filter(Boolean);
    try {
      const updated = await api<Profile>('/style-profile', {
        method: 'PUT',
        body: {
          voice: profile.voice || undefined,
          forbiddenWords: csv(forbidden),
          englishTerms: csv(english),
          footerTemplate: profile.footerTemplate || undefined,
          hashtagRules: profile.hashtagRules || undefined,
          usedDisclosure: profile.usedDisclosure || undefined,
          hookStyles: profile.hookStyles.filter((h) => h.category.trim() && h.style.trim()),
        },
      });
      setProfile(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-2 text-2xl font-bold">{t('Post style')}</h1>
      <p className="mb-6 text-sm text-gray-600">
        Copy rules applied to every generated listing — the goal: posts
        indistinguishable from ones you write yourself.
      </p>

      <form onSubmit={save} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6">
        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <label className="block">
          <span className={label}>Voice</span>
          <input
            value={profile.voice ?? ''}
            onChange={(e) => setProfile({ ...profile, voice: e.target.value })}
            placeholder="e.g. বন্ধুর মতো, সরাসরি, hype নয়"
            className={field}
          />
        </label>

        <label className="block">
          <span className={label}>Forbidden words</span>
          <input
            value={forbidden}
            onChange={(e) => setForbidden(e.target.value)}
            placeholder="comma separated — e.g. অসাধারণ, সেরা, আমরা"
            className={field}
          />
        </label>

        <label className="block">
          <span className={label}>Terms that stay in English</span>
          <input
            value={english}
            onChange={(e) => setEnglish(e.target.value)}
            placeholder="comma separated — e.g. RAM, SSD, router, warranty"
            className={field}
          />
        </label>

        <label className="block">
          <span className={label}>Footer block</span>
          <textarea
            rows={3}
            value={profile.footerTemplate ?? ''}
            onChange={(e) => setProfile({ ...profile, footerTemplate: e.target.value })}
            placeholder={'📞 01XXXXXXXXX\n📍 আপনার ঠিকানা'}
            className={field}
          />
          <span className={hint}>Appears verbatim at the end of every post.</span>
        </label>

        <label className="block">
          <span className={label}>Hashtag rules</span>
          <input
            value={profile.hashtagRules ?? ''}
            onChange={(e) => setProfile({ ...profile, hashtagRules: e.target.value })}
            placeholder="e.g. সবসময় #TechMohol + category hashtag, সর্বোচ্চ ৫টা"
            className={field}
          />
        </label>

        {features.condition && (
          <label className="block">
            <span className={label}>Used-item disclosure</span>
            <textarea
              rows={2}
              value={profile.usedDisclosure ?? ''}
              onChange={(e) => setProfile({ ...profile, usedDisclosure: e.target.value })}
              placeholder="e.g. Used হলে সেটা স্পষ্ট লিখবে + shop warranty উল্লেখ করবে"
              className={field}
            />
          </label>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium">Hook style per category</span>
            <button
              type="button"
              onClick={() =>
                setProfile({
                  ...profile,
                  hookStyles: [...profile.hookStyles, { category: '', style: '' }],
                })
              }
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              + Add category
            </button>
          </div>
          {profile.hookStyles.length === 0 && (
            <p className="text-sm text-gray-500">
              No category rules — every post gets a short optional hook.
            </p>
          )}
          <div className="space-y-2">
            {profile.hookStyles.map((h, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={h.category}
                  onChange={(e) => setHook(i, 'category', e.target.value)}
                  placeholder="category"
                  className={`${field} w-32 flex-none`}
                />
                <input
                  value={h.style}
                  onChange={(e) => setHook(i, 'style', e.target.value)}
                  placeholder='hook guidance — e.g. "বিদ্যুৎ খরচ কম benefit দিয়ে শুরু"'
                  className={field}
                />
                <button
                  type="button"
                  onClick={() =>
                    setProfile({
                      ...profile,
                      hookStyles: profile.hookStyles.filter((_, j) => j !== i),
                    })
                  }
                  className="flex-none rounded-md px-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="Remove hook style"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Saving…') : t('Save style')}
          </button>
          {saved && <span className="text-sm font-medium text-green-600">{t('Saved ✓')}</span>}
        </div>
      </form>
    </div>
  );
}
