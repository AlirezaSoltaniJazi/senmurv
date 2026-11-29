# Translations (i18n)

The side panel is translated into 13 languages. The picker order is English (the source language and the fallback for everything), then Persian, Arabic, and the languages of the Data tab's countries.

| Code | Language           | Direction |
| ---- | ------------------ | --------- |
| `en` | English (source)   | LTR       |
| `fa` | Persian — فارسی    | **RTL**   |
| `ar` | Arabic — العربية   | **RTL**   |
| `pt` | Portuguese         | LTR       |
| `nl` | Dutch              | LTR       |
| `de` | German             | LTR       |
| `it` | Italian            | LTR       |
| `fr` | French             | LTR       |
| `es` | Spanish            | LTR       |
| `nb` | Norwegian (Bokmål) | LTR       |
| `sv` | Swedish            | LTR       |
| `fi` | Finnish            | LTR       |
| `cs` | Czech              | LTR       |

Users pick the language in **Settings › Appearance › Language**. It is stored in prefs (`Prefs.language`) and applied before the panel's first paint.

## Layout

```
src/locales/
  en/                 ← source of truth: every key exists here first
    common.json       ← shared words (Save, Cancel, Copy…) + app shell
    tabs.json         ← tab names, summaries, Guide bullets (PANEL_TABS)
    tools.json        ← tool names + limits (TOOLS) and the launcher UI
    settings.json     ← every setting's label + hint (SETTINGS) + Settings UI
    data.json, recorder.json, … one file per tab / area
    tool-<key>.json   ← one file per Tools sub-tool
  fa/ ar/ pt/ …       ← same file names, same keys, translated values
public/_locales/<chrome-code>/messages.json
                      ← ONLY the manifest strings (store description). Chrome
                        picks these from the browser language, so they are
                        separate from the panel's own, user-selectable language.
```

Code lives in `src/shared/i18n/` (pure: languages, formatting, plural rules, catalog loading) and `src/sidepanel/i18n.tsx` (`useT` / `useI18n`) + `src/sidepanel/I18nProvider.tsx`.

## Using it in a component

```tsx
import { useT } from '@/sidepanel/i18n';

const t = useT('scripts'); // one namespace = one JSON file
t('save'); // typed: only keys present in en/scripts.json compile
t('ranScript', { name: script.name }); // "Ran “{name}” in the page."
t('deleted', { count: n }); // plural form picked by `count`
t.rich('hint', { key: <kbd>Enter</kbd> }); // a React node inside a sentence
t.dyn(`${tool.key}.label`); // computed key (untyped; English fallback)
```

`useI18n()` gives `language`, `dir` and `intlLocale` — pass `intlLocale` to `toLocaleDateString` / `Intl.*` for display formatting.

## Rules (best practice, enforced by review and `tests/shared/i18n.test.ts`)

1. **English first.** Add the key to `en/<ns>.json`, use it, and the other languages fall back to English until translated. Never hard-code user-visible text in a component — `npm run i18n:check` flags leftovers.
2. **Whole sentences, never fragments.** `"Deleted {count} cookies."`, not `"Deleted " + n + " cookies."` — word order differs per language (Persian/Arabic put the verb last or first; German moves it).
3. **Placeholders are `{name}`** and must appear, unchanged, in every translation of that key. Never translate the name inside the braces.
4. **Plurals are objects**, keyed by CLDR category: `{ "one": "{count} item", "other": "{count} items" }`. `other` is required. Languages need different categories — Arabic uses `zero one two few many other`, Czech `one few many other`, Persian only `one other`. Selection uses `Intl.PluralRules`, so a translation may add the categories its language needs.
5. **Keep technical tokens verbatim:** code, CSS/XPath, `data-testid`, framework names (Playwright, Cypress…), `localStorage`, HTTP terms, file extensions, keyboard key names (`Enter`, `Ctrl`), `{placeholders}`, emoji and symbols like `→ ↻ ⛶`.
6. **Direction:** never use physical `left`/`right` in CSS — use logical properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`). In RTL languages flip arrows that mean "back"/"next" in the translation itself (`"← Tools"` becomes `"→ ابزارها"`). Code, selectors, JSON and numbers stay left-to-right (see the `[dir='rtl']` rules at the end of `styles.css`); free text inputs use `unicode-bidi: plaintext`, and values that may be in another script get `dir="auto"`.
7. **Numbers and dates** are formatted with `intlLocale` (Gregorian calendar, Latin digits in every language — Track/My Tasks store Gregorian dates and values are often copied into test fields).
8. **Country names** come from `Intl.DisplayNames` (`localeCountryName()`), so they need no catalog entry.
9. **Brand stays as is:** "Senmurv".

## Translation status

Non-English catalogs were machine-translated and have not yet been reviewed by native speakers. Corrections are welcome: edit `src/locales/<code>/<namespace>.json` — `npm test` checks every file has the same keys and placeholders as English.
