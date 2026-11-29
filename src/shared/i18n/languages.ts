/**
 * Side-panel UI languages, in picker order: English first (the source language
 * and the fallback for any missing string), Persian, Arabic, then the languages
 * of the Data tab's countries.
 */
export const UI_LANGUAGES = [
  'en',
  'fa',
  'ar',
  'pt',
  'nl',
  'de',
  'it',
  'fr',
  'es',
  'nb',
  'sv',
  'fi',
  'cs',
] as const;

export type UiLanguage = (typeof UI_LANGUAGES)[number];

export const DEFAULT_UI_LANGUAGE: UiLanguage = 'en';

export interface UiLanguageInfo {
  readonly code: UiLanguage;
  /** The language's name in itself — what a speaker looks for in a picker. */
  readonly nativeName: string;
  /** The English name, shown alongside so an English reader can still find it. */
  readonly englishName: string;
  readonly dir: 'ltr' | 'rtl';
}

export const UI_LANGUAGE_INFO: Readonly<Record<UiLanguage, UiLanguageInfo>> = {
  en: { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  fa: { code: 'fa', nativeName: 'فارسی', englishName: 'Persian', dir: 'rtl' },
  ar: { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
  pt: { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr' },
  nl: { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', dir: 'ltr' },
  de: { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  it: { code: 'it', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr' },
  fr: { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  es: { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  nb: { code: 'nb', nativeName: 'Norsk (bokmål)', englishName: 'Norwegian', dir: 'ltr' },
  sv: { code: 'sv', nativeName: 'Svenska', englishName: 'Swedish', dir: 'ltr' },
  fi: { code: 'fi', nativeName: 'Suomi', englishName: 'Finnish', dir: 'ltr' },
  cs: { code: 'cs', nativeName: 'Čeština', englishName: 'Czech', dir: 'ltr' },
};

export function isUiLanguage(value: unknown): value is UiLanguage {
  return typeof value === 'string' && (UI_LANGUAGES as readonly string[]).includes(value);
}

/**
 * The BCP 47 tag for `Intl` formatting in the panel. Pinned to the Gregorian
 * calendar and Latin digits: Track / My Tasks store and lay out Gregorian dates,
 * and values here are often copied into test fields, so a Persian or Arabic UI
 * must not silently switch calendars or numerals under them.
 */
export function intlLocaleFor(language: UiLanguage): string {
  return `${language}-u-ca-gregory-nu-latn`;
}
