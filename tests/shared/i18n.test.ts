import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EN_CATALOG, lookupMessage, NAMESPACES } from '@/shared/i18n/catalog';
import type { Catalog } from '@/shared/i18n/catalog';
import {
  formatMessage,
  interpolate,
  isPluralMessage,
  placeholdersOf,
  selectPlural,
  splitPlaceholders,
} from '@/shared/i18n/format';
import type { Message, PluralMessage } from '@/shared/i18n/format';
import {
  intlLocaleFor,
  isUiLanguage,
  UI_LANGUAGE_INFO,
  UI_LANGUAGES,
} from '@/shared/i18n/languages';
import { PANEL_TABS } from '@/shared/panel-tabs';
import { SETTINGS, SETTINGS_SECTIONS } from '@/shared/settings-index';
import { TOOLS } from '@/shared/tools';

const LOCALES_DIR = 'src/locales';

function readCatalog(language: string): Record<string, Record<string, Message>> {
  const out: Record<string, Record<string, Message>> = {};
  for (const file of readdirSync(`${LOCALES_DIR}/${language}`)) {
    if (file.endsWith('.json')) {
      out[file.slice(0, -5)] = JSON.parse(
        readFileSync(`${LOCALES_DIR}/${language}/${file}`, 'utf8')
      );
    }
  }
  return out;
}

const translatedLanguages = readdirSync(LOCALES_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'en')
  .map((d) => d.name);

describe('languages', () => {
  it('lists English first, then Persian and Arabic', () => {
    expect(UI_LANGUAGES.slice(0, 3)).toEqual(['en', 'fa', 'ar']);
    expect(new Set(UI_LANGUAGES).size).toBe(UI_LANGUAGES.length);
  });

  it('marks only Persian and Arabic as right-to-left', () => {
    const rtl = UI_LANGUAGES.filter((l) => UI_LANGUAGE_INFO[l].dir === 'rtl');
    expect(rtl).toEqual(['fa', 'ar']);
  });

  it('validates codes', () => {
    expect(isUiLanguage('fa')).toBe(true);
    expect(isUiLanguage('xx')).toBe(false);
    expect(isUiLanguage(3)).toBe(false);
  });

  it('formats with the Gregorian calendar and Latin digits in every language', () => {
    const d = new Date(Date.UTC(2026, 0, 15));
    for (const l of UI_LANGUAGES) {
      const s = d.toLocaleDateString(intlLocaleFor(l), { year: 'numeric', timeZone: 'UTC' });
      expect(s).toContain('2026');
    }
  });
});

describe('format', () => {
  it('interpolates named placeholders and keeps unknown ones visible', () => {
    expect(interpolate('Hi {name}, {n}!', { name: 'Ana', n: 3 })).toBe('Hi Ana, 3!');
    expect(interpolate('Hi {missing}', {})).toBe('Hi {missing}');
  });

  it('picks CLDR plural forms per language', () => {
    const en: PluralMessage = { one: '{count} item', other: '{count} items' };
    expect(formatMessage('en', en, { count: 1 })).toBe('1 item');
    expect(formatMessage('en', en, { count: 5 })).toBe('5 items');

    const ar: PluralMessage = { zero: 'z', one: 'o', two: 't', few: 'f', many: 'm', other: 'x' };
    expect([0, 1, 2, 3, 11, 100].map((n) => selectPlural('ar', ar, n))).toEqual([
      'z',
      'o',
      't',
      'f',
      'm',
      'x',
    ]);

    const cs: PluralMessage = { one: 'o', few: 'f', many: 'm', other: 'x' };
    expect([1, 3, 5].map((n) => selectPlural('cs', cs, n))).toEqual(['o', 'f', 'x']);
  });

  it('falls back to `other` and prefers an explicit zero', () => {
    expect(selectPlural('ar', { other: 'x' }, 2)).toBe('x');
    expect(selectPlural('en', { zero: 'none', one: 'o', other: 'x' }, 0)).toBe('none');
  });

  it('joins list messages and collects placeholders across forms', () => {
    expect(formatMessage('en', ['a {x}', 'b'], { x: 1 })).toBe('a 1\nb');
    expect(placeholdersOf({ one: '{count} in {where}', other: '{count}' })).toEqual([
      'count',
      'where',
    ]);
  });

  it('splits a template for rich rendering', () => {
    expect(splitPlaceholders('Press {key} now')).toEqual([
      { text: 'Press ' },
      { name: 'key' },
      { text: ' now' },
    ]);
  });

  it('looks up the language, then English, then the key', () => {
    const fa: Catalog = { common: { save: 'ذخیره' } };
    expect(lookupMessage(fa, 'common', 'save')).toBe('ذخیره');
    expect(lookupMessage(fa, 'common', 'cancel')).toBe('Cancel');
    expect(lookupMessage(fa, 'common', 'no-such-key')).toBe('no-such-key');
  });
});

describe('English catalog', () => {
  it('has a JSON file for every namespace and nothing extra', () => {
    expect(Object.keys(readCatalog('en')).sort()).toEqual([...NAMESPACES].sort());
  });

  it('has no empty messages and well-formed plurals', () => {
    for (const ns of NAMESPACES) {
      for (const [key, msg] of Object.entries(EN_CATALOG[ns] as Record<string, Message>)) {
        const where = `en/${ns}.json › ${key}`;
        if (typeof msg === 'string') expect(msg.trim(), where).not.toBe('');
        else if (Array.isArray(msg)) expect(msg.length, where).toBeGreaterThan(0);
        else expect(isPluralMessage(msg), where).toBe(true);
      }
    }
  });

  it('covers every tab, tool and setting in the registries', () => {
    const tabs = EN_CATALOG.tabs as Record<string, Message>;
    for (const t of PANEL_TABS) {
      expect(tabs[`${t.key}.label`], t.key).toBeTruthy();
      expect(tabs[`${t.key}.summary`], t.key).toBeTruthy();
      expect(Array.isArray(tabs[`${t.key}.items`]), t.key).toBe(true);
    }
    const tools = EN_CATALOG.tools as Record<string, Message>;
    for (const t of TOOLS) {
      expect(tools[`${t.key}.label`], t.key).toBeTruthy();
      expect(tools[`${t.key}.blurb`], t.key).toBeTruthy();
    }
    const settings = EN_CATALOG.settings as Record<string, Message>;
    for (const s of Object.values(SETTINGS)) {
      expect(settings[`${s.id}.label`], s.id).toBeTruthy();
      expect(settings[`${s.id}.hint`], s.id).toBeTruthy();
    }
    for (const s of SETTINGS_SECTIONS) expect(settings[`section.${s.key}`], s.key).toBeTruthy();
  });
});

describe('translated catalogs', () => {
  it('exist for every non-English UI language and nothing else', () => {
    expect(translatedLanguages.sort()).toEqual(UI_LANGUAGES.filter((l) => l !== 'en').sort());
  });

  const en = readCatalog('en');
  for (const language of translatedLanguages) {
    describe(language, () => {
      const catalog = readCatalog(language);
      const categories = new Set<string>([
        ...new Intl.PluralRules(language).resolvedOptions().pluralCategories,
        'zero', // always allowed as an explicit "none" form
      ]);

      it('has exactly the English namespaces and keys (no missing, no stale)', () => {
        expect(Object.keys(catalog).sort()).toEqual(Object.keys(en).sort());
        for (const ns of Object.keys(en)) {
          expect(Object.keys(catalog[ns] ?? {}).sort(), `${language}/${ns}.json`).toEqual(
            Object.keys(en[ns] ?? {}).sort()
          );
        }
      });

      it('keeps every placeholder and message shape', () => {
        for (const [ns, messages] of Object.entries(en)) {
          for (const [key, source] of Object.entries(messages)) {
            const msg = catalog[ns]?.[key];
            if (msg === undefined) continue; // reported by the key test above
            const where = `${language}/${ns}.json › ${key}`;
            expect(placeholdersOf(msg), where).toEqual(placeholdersOf(source));
            expect(Array.isArray(msg), where).toBe(Array.isArray(source));
            expect(isPluralMessage(msg), where).toBe(isPluralMessage(source));
            if (typeof msg === 'string') expect(msg.trim(), where).not.toBe('');
          }
        }
      });

      it(`uses only plural categories ${language} has`, () => {
        for (const [ns, messages] of Object.entries(catalog)) {
          for (const [key, msg] of Object.entries(messages)) {
            if (!isPluralMessage(msg)) continue;
            for (const cat of Object.keys(msg)) {
              expect(categories.has(cat), `${language}/${ns}.json › ${key} › ${cat}`).toBe(true);
            }
          }
        }
      });
    });
  }
});
