import { createContext, Fragment, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { EN_AS_CATALOG, lookupMessage, NAMESPACES } from '@/shared/i18n/catalog';
import { parseErrorCode } from '@/shared/errors';
import type { Catalog, MessageKey, Namespace } from '@/shared/i18n/catalog';
import { formatMessage, splitPlaceholders } from '@/shared/i18n/format';
import type { MessageVars } from '@/shared/i18n/format';
import { DEFAULT_UI_LANGUAGE, intlLocaleFor } from '@/shared/i18n/languages';
import type { UiLanguage } from '@/shared/i18n/languages';

export interface I18nValue {
  language: UiLanguage;
  /** Switch the UI language (the caller persists it). */
  setLanguage: (language: UiLanguage) => void;
  dir: 'ltr' | 'rtl';
  /** BCP 47 tag for Intl date/number formatting (Gregorian, Latin digits). */
  intlLocale: string;
  catalog: Catalog;
}

export const I18nContext = createContext<I18nValue>({
  language: DEFAULT_UI_LANGUAGE,
  setLanguage: () => undefined,
  dir: 'ltr',
  intlLocale: intlLocaleFor(DEFAULT_UI_LANGUAGE),
  catalog: EN_AS_CATALOG,
});

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

/** A namespace-bound translator. Keys are checked against the English catalog. */
export interface TFunction<N extends Namespace> {
  /** Plain text, with `{placeholders}` filled and plural forms picked by `count`. */
  (key: MessageKey<N>, vars?: MessageVars): string;
  /** Like `t`, but placeholders may be React nodes (e.g. a `<kbd>` mid-sentence). */
  rich: (key: MessageKey<N>, nodes: Readonly<Record<string, ReactNode>>) => ReactNode;
  /** A list message (e.g. Guide bullets) as an array of strings; accepts computed keys. */
  list: (key: string, vars?: MessageVars) => string[];
  /** Untyped lookup for computed keys (`${toolKey}.label`); English, then the key, as fallback. */
  dyn: (key: string, vars?: MessageVars) => string;
}

export function makeTranslator<N extends Namespace>(
  language: UiLanguage,
  catalog: Catalog,
  ns: N
): TFunction<N> {
  const dyn = (key: string, vars?: MessageVars): string =>
    formatMessage(language, lookupMessage(catalog, ns, key), vars);
  const t = ((key: MessageKey<N>, vars?: MessageVars) => dyn(key, vars)) as TFunction<N>;
  t.dyn = dyn;
  t.list = (key, vars) => {
    const m = lookupMessage(catalog, ns, key);
    return Array.isArray(m)
      ? m.map((s: string) => formatMessage(language, s, vars))
      : [dyn(key, vars)];
  };
  t.rich = (key, nodes) => {
    const text = dyn(key);
    return (
      <>
        {splitPlaceholders(text).map((part, i) =>
          part.name !== undefined ? (
            <Fragment key={i}>{nodes[part.name] ?? `{${part.name}}`}</Fragment>
          ) : (
            <Fragment key={i}>{part.text}</Fragment>
          )
        )}
      </>
    );
  };
  return t;
}

/**
 * Text for a failure in the UI language: a coded one (`<namespace>:<key>`,
 * shared/errors.ts) is translated, anything else keeps its English `error`.
 * Runtime-message results are already localized centrally; use this for
 * failures produced inside the panel (e.g. import-file parsing).
 */
export function useErrorText(): (failure: {
  error: string;
  code?: string;
  vars?: MessageVars;
}) => string {
  const { language, catalog } = useI18n();
  return useMemo(
    () => (failure) => localizeError(language, catalog, failure.code, failure.vars, failure.error),
    [language, catalog]
  );
}

/** Translate a coded failure; unknown namespace/key → the English text. */
export function localizeError(
  language: UiLanguage,
  catalog: Catalog,
  code: string | undefined,
  vars: MessageVars | undefined,
  english: string
): string {
  if (!code) return english;
  const parsed = parseErrorCode(code);
  if (!parsed || !(NAMESPACES as string[]).includes(parsed.namespace)) return english;
  const ns = parsed.namespace as Namespace;
  const message = catalog[ns]?.[parsed.key] ?? EN_AS_CATALOG[ns]?.[parsed.key];
  return message === undefined ? english : formatMessage(language, message, vars);
}

/** `const t = useT('data'); t('regenerate')` — the translator for one namespace. */
export function useT<N extends Namespace>(ns: N): TFunction<N> {
  const { language, catalog } = useI18n();
  return useMemo(() => makeTranslator(language, catalog, ns), [language, catalog, ns]);
}
