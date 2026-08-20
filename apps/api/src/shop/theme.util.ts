import {
  DEFAULT_THEME,
  ShopTheme,
  THEME_SECTION_KEYS,
  ThemeSectionKey,
} from '../schemas';

/**
 * Fill defaults and repair the section list: every key exactly once (order
 * preserved for known keys, missing ones appended), products always visible.
 */
export function normalizeTheme(raw: Partial<ShopTheme> | null | undefined): ShopTheme {
  if (!raw) return DEFAULT_THEME;

  const seen = new Set<ThemeSectionKey>();
  const sections: ShopTheme['sections'] = [];
  for (const section of raw.sections ?? []) {
    if (!THEME_SECTION_KEYS.includes(section.key) || seen.has(section.key)) continue;
    seen.add(section.key);
    sections.push({
      key: section.key,
      visible: section.key === 'products' ? true : !!section.visible,
    });
  }
  for (const key of THEME_SECTION_KEYS) {
    if (!seen.has(key)) {
      sections.push(DEFAULT_THEME.sections.find((s) => s.key === key)!);
    }
  }

  return {
    preset: raw.preset ?? DEFAULT_THEME.preset,
    lang: raw.lang === 'en' ? 'en' : 'bn',
    accent: raw.accent ?? null,
    cardStyle: raw.cardStyle ?? DEFAULT_THEME.cardStyle,
    showNameOnBanner: raw.showNameOnBanner === true,
    cardOptions: { ...DEFAULT_THEME.cardOptions, ...(raw.cardOptions ?? {}) },
    sections,
  };
}
