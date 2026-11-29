import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { EN_AS_CATALOG, loadCatalog } from '@/shared/i18n/catalog';
import type { Catalog } from '@/shared/i18n/catalog';
import { DEFAULT_UI_LANGUAGE, intlLocaleFor, UI_LANGUAGE_INFO } from '@/shared/i18n/languages';
import type { UiLanguage } from '@/shared/i18n/languages';
import { setErrorLocalizer } from '@/shared/messages';
import { I18nContext, localizeError } from './i18n';
import type { I18nValue } from './i18n';

/**
 * Holds the UI language and its loaded catalog. The catalog is swapped in only
 * once it has loaded, so switching language never flashes untranslated keys —
 * the old language stays on screen for the few ms the JSON chunks take.
 */
export function I18nProvider({
  initialLanguage = DEFAULT_UI_LANGUAGE,
  initialCatalog = EN_AS_CATALOG,
  children,
}: {
  initialLanguage?: UiLanguage;
  /** The catalog for `initialLanguage`, already loaded — avoids a first English frame. */
  initialCatalog?: Catalog;
  children: ReactNode;
}): ReactElement {
  const [language, setLanguageState] = useState<UiLanguage>(initialLanguage);
  const [loaded, setLoaded] = useState<{ language: UiLanguage; catalog: Catalog }>({
    language: initialLanguage,
    catalog: initialCatalog,
  });

  useEffect(() => {
    if (language === loaded.language) return undefined;
    let cancelled = false;
    void loadCatalog(language).then((catalog) => {
      if (!cancelled) setLoaded({ language, catalog });
    });
    return () => {
      cancelled = true;
    };
  }, [language, loaded.language]);

  // Direction and lang follow the language actually on screen, so an RTL
  // layout never pairs with still-English text (or the reverse).
  // Coded failures from the service worker / content scripts are translated
  // centrally (shared/messages.ts) with whatever catalog is on screen.
  useEffect(() => {
    const { language: lang, catalog } = loaded;
    setErrorLocalizer((code, vars, english) => localizeError(lang, catalog, code, vars, english));
    return () => setErrorLocalizer(null);
  }, [loaded]);

  const shown = loaded.language;
  const dir = UI_LANGUAGE_INFO[shown].dir;
  useEffect(() => {
    document.documentElement.lang = shown;
    document.documentElement.dir = dir;
  }, [shown, dir]);

  const setLanguage = useCallback((next: UiLanguage) => setLanguageState(next), []);
  const value = useMemo<I18nValue>(
    () => ({
      language: shown,
      setLanguage,
      dir,
      intlLocale: intlLocaleFor(shown),
      catalog: loaded.catalog,
    }),
    [shown, setLanguage, dir, loaded.catalog]
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
