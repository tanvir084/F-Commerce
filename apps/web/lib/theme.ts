/** Storefront theme system — mirrors the API's ShopTheme shape. */

export type ThemePreset = 'navy' | 'emerald' | 'violet' | 'minimal';
export type ThemeCardStyle = 'grid' | 'list' | 'large';
export type ThemeSectionKey = 'trust' | 'delivery' | 'categories' | 'products';

export type ThemeLang = 'bn' | 'en';

export interface ShopTheme {
  preset: ThemePreset;
  lang: ThemeLang;
  accent: string | null;
  cardStyle: ThemeCardStyle;
  /** Overlay the shop name on the banner image (off: the artwork speaks). */
  showNameOnBanner: boolean;
  cardOptions: {
    warranty: boolean;
    conditionBadge: boolean;
    stockStatus: boolean;
    specsPreview: boolean;
  };
  sections: Array<{ key: ThemeSectionKey; visible: boolean }>;
}

export const THEME_ACCENTS = ['#f59e0b', '#34d399', '#60a5fa', '#f472b6', '#facc15'];

export const DEFAULT_THEME: ShopTheme = {
  preset: 'navy',
  lang: 'bn',
  accent: null,
  cardStyle: 'grid',
  showNameOnBanner: false,
  cardOptions: {
    warranty: true,
    conditionBadge: true,
    stockStatus: true,
    specsPreview: false,
  },
  sections: [
    { key: 'trust', visible: true },
    { key: 'delivery', visible: true },
    { key: 'categories', visible: false },
    { key: 'products', visible: true },
  ],
};

export interface PresetPalette {
  /** Storefront header band. */
  header: string;
  headerText: string;
  headerSubText: string;
  /** Trust chips + outline button on the header. */
  chipBorder: string;
  chipBg: string;
  chipText: string;
  outlineBtnBorder: string;
  outlineBtnText: string;
  /** Page + cards. */
  pageBg: string;
  priceColor: string;
  /** Default accent when theme.accent is null. */
  accent: string;
  /** Editor swatch label. */
  label: string;
}

export const PRESETS: Record<ThemePreset, PresetPalette> = {
  navy: {
    header: '#0f172a',
    headerText: '#ffffff',
    headerSubText: '#94a3b8',
    chipBorder: '#334155',
    chipBg: 'rgba(255,255,255,0.05)',
    chipText: '#e2e8f0',
    outlineBtnBorder: '#475569',
    outlineBtnText: '#e2e8f0',
    pageBg: '#f8fafc',
    priceColor: '#0f172a',
    accent: '#f59e0b',
    label: 'Navy',
  },
  emerald: {
    header: '#064e3b',
    headerText: '#ffffff',
    headerSubText: '#6ee7b7',
    chipBorder: '#065f46',
    chipBg: 'rgba(255,255,255,0.05)',
    chipText: '#d1fae5',
    outlineBtnBorder: '#047857',
    outlineBtnText: '#d1fae5',
    pageBg: '#f7faf9',
    priceColor: '#064e3b',
    accent: '#34d399',
    label: 'Emerald',
  },
  violet: {
    header: '#4c1d95',
    headerText: '#ffffff',
    headerSubText: '#d8b4fe',
    chipBorder: '#6d28d9',
    chipBg: 'rgba(255,255,255,0.06)',
    chipText: '#ede9fe',
    outlineBtnBorder: '#7c3aed',
    outlineBtnText: '#ede9fe',
    pageBg: '#faf9fc',
    priceColor: '#4c1d95',
    accent: '#f0abfc',
    label: 'Violet',
  },
  minimal: {
    header: '#ffffff',
    headerText: '#0f172a',
    headerSubText: '#64748b',
    chipBorder: '#e2e8f0',
    chipBg: '#f8fafc',
    chipText: '#334155',
    outlineBtnBorder: '#cbd5e1',
    outlineBtnText: '#0f172a',
    pageBg: '#ffffff',
    priceColor: '#0f172a',
    accent: '#0f172a',
    label: 'Minimal',
  },
};

/** Resolved colors for rendering: palette + effective accent. */
export function resolveTheme(theme: ShopTheme) {
  const palette = PRESETS[theme.preset] ?? PRESETS.navy;
  const accent = theme.accent ?? palette.accent;
  // All accents are light enough for dark text — except minimal's near-black.
  const accentText = accent === '#0f172a' ? '#ffffff' : '#0f172a';
  return { palette, accent, accentText };
}

/** Client-side safety net mirroring the API's normalizeTheme. */
export function normalizeTheme(raw: Partial<ShopTheme> | null | undefined): ShopTheme {
  if (!raw) return DEFAULT_THEME;
  const keys: ThemeSectionKey[] = ['trust', 'delivery', 'categories', 'products'];
  const seen = new Set<string>();
  const sections: ShopTheme['sections'] = [];
  for (const s of raw.sections ?? []) {
    if (!keys.includes(s.key) || seen.has(s.key)) continue;
    seen.add(s.key);
    sections.push({ key: s.key, visible: s.key === 'products' ? true : !!s.visible });
  }
  for (const key of keys) {
    if (!seen.has(key)) sections.push(DEFAULT_THEME.sections.find((d) => d.key === key)!);
  }
  return {
    preset: raw.preset ?? 'navy',
    lang: raw.lang === 'en' ? 'en' : 'bn',
    accent: raw.accent ?? null,
    cardStyle: raw.cardStyle ?? 'grid',
    showNameOnBanner: raw.showNameOnBanner === true,
    cardOptions: { ...DEFAULT_THEME.cardOptions, ...(raw.cardOptions ?? {}) },
    sections,
  };
}

export const SECTION_LABELS: Record<ThemeSectionKey, string> = {
  trust: 'Trust strip',
  delivery: 'ডেলিভারি তথ্য',
  categories: 'Category tabs',
  products: 'Products',
};
