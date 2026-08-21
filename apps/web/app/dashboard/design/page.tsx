'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError, revalidateStorefront } from '@/lib/api';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from '@/components/icons';
import { useFeatures } from '@/lib/shop-features';
import {
  DEFAULT_THEME,
  normalizeTheme,
  PRESETS,
  SECTION_LABELS,
  ShopTheme,
  THEME_ACCENTS,
  ThemePreset,
} from '@/lib/theme';

interface ShopMe {
  slug: string;
  theme: ShopTheme;
  tagline: string | null;
  bannerImage: string | null;
  notice: { text: string; tone: NoticeTone; active: boolean } | null;
}

type NoticeTone = 'info' | 'success' | 'warning';

const TONE_LABELS: Array<[NoticeTone, string]> = [
  ['info', 'Info'],
  ['success', 'Good news'],
  ['warning', 'Attention'],
];

const cardTitle = 'font-grotesk text-[11px] uppercase tracking-[0.12em] text-slate-400';

export default function StorefrontDesignPage() {
  const { t } = useT();
  const [slug, setSlug] = useState<string | null>(null);
  const features = useFeatures();
  const [theme, setTheme] = useState<ShopTheme>(DEFAULT_THEME);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [tagline, setTagline] = useState('');
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState({
    text: '',
    tone: 'info' as NoticeTone,
    active: false,
  });

  const load = () =>
    api<ShopMe>('/shops/me')
      .then((s) => {
        setSlug(s.slug);
        setTheme(normalizeTheme(s.theme));
        setBanner(s.bannerImage ?? null);
        setTagline(s.tagline ?? '');
        if (s.notice) setNotice(s.notice);
      })
      .catch(() => setError(t('Could not load your shop')));

  useEffect(() => {
    void load();
  }, []);

  async function uploadBanner(file: File) {
    setError(null);
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const shop = await api<ShopMe>('/shops/me/banner', { method: 'POST', formData });
      setBanner(shop.bannerImage ?? null);
      if (slug) await revalidateStorefront(slug);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Upload failed'));
    } finally {
      setUploading(false);
    }
  }

  async function removeBanner() {
    setError(null);
    try {
      await api('/shops/me/banner', { method: 'DELETE' });
      setBanner(null);
      if (slug) await revalidateStorefront(slug);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Delete failed'));
    }
  }

  async function saveNotice(next: typeof notice) {
    setNotice(next);
    setError(null);
    try {
      await api('/shops/me', {
        method: 'PATCH',
        body: {
          notice: next.text.trim()
            ? { text: next.text.trim(), tone: next.tone, active: next.active }
            : null,
        },
      });
      if (slug) await revalidateStorefront(slug);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  // Truly live preview: every (unsaved) change re-renders the storefront in
  // the phone frame with the draft theme, bypassing the public cache.
  useEffect(() => {
    if (!slug) return;
    const timer = setTimeout(() => {
      setPreviewSrc(
        `/s/${slug}?preview=1&theme=${encodeURIComponent(JSON.stringify(theme))}`,
      );
    }, 350);
    return () => clearTimeout(timer);
  }, [slug, theme]);

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await api('/shops/me', {
        method: 'PATCH',
        body: { theme, tagline: tagline.trim() },
      });
      if (slug) await revalidateStorefront(slug); // buyers see it immediately
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  function moveSection(index: number, delta: -1 | 1) {
    setTheme((t) => {
      const sections = [...t.sections];
      const target = index + delta;
      if (target < 0 || target >= sections.length) return t;
      [sections[index], sections[target]] = [sections[target], sections[index]];
      return { ...t, sections };
    });
  }

  function toggleSection(index: number) {
    setTheme((t) => ({
      ...t,
      sections: t.sections.map((s, i) =>
        i === index && s.key !== 'products' ? { ...s, visible: !s.visible } : s,
      ),
    }));
  }

  // Only offer card lines the shop's products actually have.
  const cardOptionLabels: Array<[keyof ShopTheme['cardOptions'], string]> = [
    ...(features.warranty
      ? ([['warranty', 'Warranty']] as Array<[keyof ShopTheme['cardOptions'], string]>)
      : []),
    ...(features.condition
      ? ([['conditionBadge', 'Condition badge']] as Array<
          [keyof ShopTheme['cardOptions'], string]
        >)
      : []),
    ['stockStatus', 'Stock status'],
    ['specsPreview', 'Specs preview'],
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="font-grotesk text-2xl font-bold">{t('Storefront design')}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            আপনার দোকান আপনার মতো সাজান — theme, section order, card style
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saved && <span className="text-sm font-semibold text-green-600">{t('Saved ✓')}</span>}
          <button
            onClick={save}
            disabled={busy}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Publishing…') : t('Publish design')}
          </button>
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="flex gap-6">
        {/* Controls */}
        <div className="flex w-[430px] flex-none flex-col gap-3.5">
          {/* Shop identity */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-sm">
            <p className={cardTitle}>{t('Shop tagline')}</p>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              maxLength={80}
              placeholder={t('e.g. Router · Mini PC · SSD — or whatever you sell')}
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-slate-400">
              {t('Shown under your shop name on the storefront.')}
            </p>
          </section>

          {/* Shop banner */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-sm">
            <p className={cardTitle}>{t('Shop banner')}</p>
            <p className="mt-1 text-[11px] text-slate-400">
              {t('A cover image is far more eye-catching than a plain header.')}
            </p>
            {banner ? (
              <div className="relative mt-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={banner}
                  alt={t('Shop banner')}
                  className="h-28 w-full rounded-xl object-cover"
                />
                <button
                  onClick={removeBanner}
                  className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow"
                  aria-label={t('Remove')}
                >
                  <XIcon size={13} strokeWidth={3} stroke="#ffffff" />
                </button>
              </div>
            ) : (
              <label className="mt-2.5 flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-slate-400 hover:border-blue-400 hover:text-blue-500">
                <PlusIcon size={20} />
                <span className="text-xs font-medium">
                  {uploading ? t('Uploading…') : t('Upload banner — 1200×400 works best')}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadBanner(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {banner && (
              <button
                onClick={() =>
                  setTheme((th) => ({ ...th, showNameOnBanner: !th.showNameOnBanner }))
                }
                className={`mt-2.5 w-full rounded-lg px-3 py-2 text-[11px] font-semibold ${
                  theme.showNameOnBanner
                    ? 'border border-blue-200 bg-blue-50 text-blue-700'
                    : 'border border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                {theme.showNameOnBanner ? '✓ ' : ''}
                {t('Show shop name on the banner')}
              </button>
            )}
          </section>

          {/* Storefront notice */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className={cardTitle}>{t('Storefront notice')}</p>
              <button
                onClick={() => void saveNotice({ ...notice, active: !notice.active })}
                disabled={!notice.text.trim()}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                  notice.active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {notice.active ? t('Showing') : t('Hidden')}
              </button>
            </div>
            <textarea
              rows={2}
              value={notice.text}
              onChange={(e) => setNotice({ ...notice, text: e.target.value })}
              onBlur={() => void saveNotice(notice)}
              maxLength={200}
              placeholder={t('e.g. ঈদের ছুটিতে delivery ২ দিন দেরি হতে পারে')}
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            <div className="mt-2 flex gap-1.5">
              {TONE_LABELS.map(([tone, label]) => (
                <button
                  key={tone}
                  onClick={() => void saveNotice({ ...notice, tone })}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                    notice.tone === tone
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 text-slate-500'
                  }`}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </section>

          {/* Theme presets */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-sm">
            <p className={cardTitle}>Theme</p>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {(Object.keys(PRESETS) as ThemePreset[]).map((preset) => {
                const p = PRESETS[preset];
                const active = theme.preset === preset;
                return (
                  <button
                    key={preset}
                    onClick={() => setTheme((t) => ({ ...t, preset }))}
                    className={`flex flex-col items-center gap-1.5 rounded-xl p-2 ${
                      active ? 'border-2 border-blue-600' : 'border border-slate-200'
                    }`}
                  >
                    <span
                      className="relative h-7 w-full rounded-md"
                      style={{
                        background: p.header,
                        border: preset === 'minimal' ? '1px solid #e2e8f0' : 'none',
                      }}
                    >
                      <span
                        className="absolute right-1 top-1 h-2.5 w-2.5 rounded-[3px]"
                        style={{ background: p.accent }}
                      />
                    </span>
                    <span className={`text-[11px] ${active ? 'font-semibold' : 'text-slate-500'}`}>
                      {p.label}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className="w-24 text-xs text-slate-500">Accent color</span>
              <button
                onClick={() => setTheme((t) => ({ ...t, accent: null }))}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  theme.accent === null
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 text-slate-500'
                }`}
              >
                Auto
              </button>
              <span className="flex gap-1.5">
                {THEME_ACCENTS.map((accent) => (
                  <button
                    key={accent}
                    onClick={() => setTheme((t) => ({ ...t, accent }))}
                    aria-label={`Accent ${accent}`}
                    className={`h-6 w-6 rounded-full ${
                      theme.accent === accent ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                    }`}
                    style={{ background: accent }}
                  />
                ))}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className="w-24 text-xs text-slate-500">Storefront ভাষা</span>
              <div className="flex overflow-hidden rounded-lg border border-slate-200 text-xs font-semibold">
                {(['bn', 'en'] as const).map((lng) => (
                  <button
                    key={lng}
                    onClick={() => setTheme((t) => ({ ...t, lang: lng }))}
                    className={`px-4 py-1.5 ${
                      theme.lang === lng ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'
                    }`}
                  >
                    {lng === 'bn' ? 'বাংলা' : 'English'}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Publish দিলে buyer-রা storefront ও price list এই ভাষায় দেখবে।
            </p>
          </section>

          {/* Card style */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-sm">
            <p className={cardTitle}>Product cards</p>
            <div className="mt-2.5 flex gap-2">
              {(['grid', 'list', 'large'] as const).map((style) => (
                <button
                  key={style}
                  onClick={() => setTheme((t) => ({ ...t, cardStyle: style }))}
                  className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold capitalize ${
                    theme.cardStyle === style
                      ? 'border-2 border-blue-600 bg-blue-50 text-blue-700'
                      : 'border border-slate-200 text-slate-500'
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {cardOptionLabels.map(([key, label]) => {
                const on = theme.cardOptions[key];
                return (
                  <button
                    key={key}
                    onClick={() =>
                      setTheme((t) => ({
                        ...t,
                        cardOptions: { ...t.cardOptions, [key]: !t.cardOptions[key] },
                      }))
                    }
                    className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                      on
                        ? 'border border-blue-200 bg-blue-50 text-blue-700'
                        : 'border border-slate-200 bg-slate-50 text-slate-400'
                    }`}
                  >
                    {on ? '✓ ' : ''}
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Sections */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4.5 shadow-sm">
            <div className="flex items-baseline justify-between">
              <p className={cardTitle}>Sections — order &amp; visibility</p>
            </div>
            <div className="mt-2.5 flex flex-col gap-2">
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-[13px] font-semibold">
                Shop header
                <span className="ml-auto text-[11px] font-normal text-slate-400">সবসময় উপরে</span>
              </div>
              {theme.sections.map((section, i) => (
                <div
                  key={section.key}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] ${
                    section.key === 'products'
                      ? 'border-slate-100 bg-slate-50 font-semibold'
                      : 'border-slate-200'
                  } ${!section.visible ? 'opacity-50' : ''}`}
                >
                  <span className="flex-1">{SECTION_LABELS[section.key]}</span>
                  <button
                    onClick={() => moveSection(i, -1)}
                    disabled={i === 0}
                    className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    aria-label="Move up"
                  >
                    <ArrowUpIcon size={14} />
                  </button>
                  <button
                    onClick={() => moveSection(i, 1)}
                    disabled={i === theme.sections.length - 1}
                    className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    aria-label="Move down"
                  >
                    <ArrowDownIcon size={14} />
                  </button>
                  {section.key === 'products' ? (
                    <span className="text-[11px] text-slate-400">সবসময় দেখাবে</span>
                  ) : (
                    <button
                      onClick={() => toggleSection(i)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        section.visible
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {section.visible ? 'Visible' : 'Hidden'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Live preview */}
        <div className="flex flex-1 flex-col items-center gap-2.5">
          <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-400">
            Live preview · /s/{slug ?? '…'} — যা দেখছেন, Publish দিলে ক্রেতারাও তাই দেখবে
          </p>
          {previewSrc && (
            <div className="w-[340px] overflow-hidden rounded-[28px] border-8 border-slate-900 shadow-2xl">
              <iframe
                key={previewSrc}
                src={previewSrc}
                className="h-[640px] w-full bg-white"
                title="Storefront preview"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
