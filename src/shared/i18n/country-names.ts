import { LOCALE_LABELS, LOCALE_REGIONS } from '@/shared/constants';
import type { UiLanguage } from '@/shared/i18n/languages';

const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

function regionNames(language: UiLanguage): Intl.DisplayNames | null {
  if (!displayNamesCache.has(language)) {
    let names: Intl.DisplayNames | null;
    try {
      names = new Intl.DisplayNames([language], { type: 'region' });
    } catch {
      names = null; // engine without DisplayNames support — English labels below
    }
    displayNamesCache.set(language, names);
  }
  return displayNamesCache.get(language) ?? null;
}

/** An ISO 3166 region code named in `language`, or null when unknown / unsupported. */
export function regionDisplayName(code: string, language: UiLanguage): string | null {
  if (!/^[A-Z]{2}$/.test(code)) return null;
  try {
    return regionNames(language)?.of(code) ?? null;
  } catch {
    return null;
  }
}

/**
 * The Data tab's country for `locale`, named in the UI language ("Iran" /
 * "ایران" / "Irán"). English keeps the hand-written LOCALE_LABELS (e.g.
 * "Czech Republic"); other languages use the browser's CLDR country names, so
 * no country name needs a translation entry of its own.
 */
export function localeCountryName(locale: string, language: UiLanguage): string {
  const fallback = LOCALE_LABELS[locale] ?? locale;
  if (language === 'en') return fallback;
  const region = LOCALE_REGIONS[locale];
  if (!region) return fallback;
  return regionNames(language)?.of(region) ?? fallback;
}
