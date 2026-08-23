'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { XIcon } from '@/components/icons';

/**
 * Search box for the storefront. Submits to the same URL the category tabs
 * use, so search, category and sort compose instead of fighting — and the
 * result stays a plain shareable link.
 */
export function StorefrontSearch({
  shopSlug,
  initialQuery,
  category,
  sort,
  lang,
  accent,
}: {
  shopSlug: string;
  initialQuery: string;
  category?: string;
  sort?: string;
  lang: ThemeLang;
  accent: string;
}) {
  const S = storefrontStrings(lang);
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);

  function go(query: string) {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    // A search spans the catalogue, so it drops the category tab; sort is
    // a preference and survives.
    if (!query.trim() && category) params.set('category', category);
    if (sort) params.set('sort', sort);
    const qs = params.toString();
    router.push(`/s/${shopSlug}${qs ? `?${qs}` : ''}`);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
      }}
      className="relative flex items-center"
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={S.searchPlaceholder}
        aria-label={S.searchPlaceholder}
        enterKeyHint="search"
        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-20 text-sm outline-none focus:border-blue-500"
      />
      {value && (
        <button
          type="button"
          aria-label={S.searchClear}
          onClick={() => {
            setValue('');
            go('');
          }}
          className="absolute right-14 text-slate-400"
        >
          <XIcon size={15} strokeWidth={2.4} />
        </button>
      )}
      <button
        type="submit"
        className="absolute right-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
        style={{ background: accent }}
      >
        {S.searchGo}
      </button>
    </form>
  );
}
