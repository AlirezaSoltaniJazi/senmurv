import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lookupMessage } from '@/shared/i18n/catalog';
import type { Catalog, Namespace } from '@/shared/i18n/catalog';
import { formatMessage } from '@/shared/i18n/format';
import { UI_LANGUAGES } from '@/shared/i18n/languages';
import { PANEL_TABS } from '@/shared/panel-tabs';
import { buildSearchIndex, scoreEntry, searchPanel } from '@/shared/search';
import { SETTINGS, SETTINGS_SECTIONS } from '@/shared/settings-index';
import { TOOLS } from '@/shared/tools';

const ids = (query: string): string[] => searchPanel(query).map((r) => r.id);

describe('buildSearchIndex', () => {
  const index = buildSearchIndex();

  it('covers every tab (except Search itself), every ready tool and every setting', () => {
    const got = new Set(index.map((e) => e.id));
    for (const t of PANEL_TABS) {
      expect(got.has(`tab:${t.key}`)).toBe(t.key !== 'search');
    }
    for (const t of TOOLS.filter((x) => x.isReady)) expect(got.has(`tool:${t.key}`)).toBe(true);
    for (const id of Object.keys(SETTINGS)) expect(got.has(`setting:${id}`)).toBe(true);
  });

  it('has unique ids', () => {
    const all = index.map((e) => e.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it('points each setting at the section it lives in', () => {
    for (const e of index) {
      if (e.target.kind === 'setting') {
        expect(e.target.section).toBe(SETTINGS[e.target.setting].section);
      }
    }
  });
});

describe('searchPanel', () => {
  it('returns nothing for a blank query', () => {
    expect(searchPanel('')).toEqual([]);
    expect(searchPanel('   ')).toEqual([]);
  });

  it('puts the Bypass tool first for "bypass" and "bypass tool"', () => {
    expect(ids('bypass')[0]).toBe('tool:bypass');
    expect(ids('Bypass Tool')[0]).toBe('tool:bypass');
  });

  it('ranks an exact title above partial matches', () => {
    expect(ids('tab order')[0]).toBe('tool:taborder');
    expect(ids('cookies')[0]).toBe('tab:cookies');
    expect(ids('jwt')[0]).toBe('tool:jwt');
  });

  it('finds settings by name and points at them', () => {
    const results = searchPanel('find timeout');
    expect(results[0]?.id).toBe('setting:find-timeout');
    expect(results[0]?.target).toEqual({
      kind: 'setting',
      section: 'flow',
      setting: 'find-timeout',
    });
    expect(ids('random number')).toContain('setting:random-number-length-default');
  });

  it('matches guide bullets, so a task word finds its tab', () => {
    expect(ids('bookmarklet')).toContain('tab:scripts');
    expect(ids('pin')).toContain('tab:accounts');
  });

  it('requires every word to match', () => {
    expect(searchPanel('bypass zzzqqq')).toEqual([]);
  });

  it('respects the limit', () => {
    expect(searchPanel('e', undefined, 3)).toHaveLength(3);
  });
});

describe('scoreEntry', () => {
  const entry = {
    id: 'x',
    target: { kind: 'tab', tab: 'data' },
    icon: '',
    title: 'Measure',
    context: 'Tool',
    description: 'Drag a region',
    keywords: '',
  } as const;

  it('is 0 for no tokens or a non-matching token', () => {
    expect(scoreEntry(entry, [])).toBe(0);
    expect(scoreEntry(entry, ['nope'])).toBe(0);
  });

  it('scores title hits above description-only hits', () => {
    expect(scoreEntry(entry, ['meas'])).toBeGreaterThan(scoreEntry(entry, ['region']));
    expect(scoreEntry(entry, ['measure'])).toBe(1000);
  });
});

describe('registries', () => {
  it('panel tabs have unique keys and guide content', () => {
    const keys = PANEL_TABS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of PANEL_TABS) {
      expect(t.summary.length).toBeGreaterThan(0);
      expect(t.items.length).toBeGreaterThan(0);
    }
  });

  it('every SETTINGS entry is keyed by its own id and lives in a real section', () => {
    const sections = new Set(SETTINGS_SECTIONS.map((s) => s.key));
    for (const [key, entry] of Object.entries(SETTINGS)) {
      expect(entry.id).toBe(key);
      expect(sections.has(entry.section)).toBe(true);
    }
    for (const s of SETTINGS_SECTIONS) {
      expect(Object.values(SETTINGS).some((e) => e.section === s.key)).toBe(true);
    }
  });

  it('the Settings tab renders an anchor for every indexed setting', () => {
    // Search jumps to [data-setting="<id>"]; a setting missing from the tab
    // would be a dead search result.
    const src = readFileSync('src/sidepanel/components/SettingsTab.tsx', 'utf8');
    for (const id of Object.keys(SETTINGS)) {
      expect(src).toContain(`id="${id}"`);
    }
  });
});

describe('search in every UI language', () => {
  for (const language of UI_LANGUAGES) {
    const catalog: Catalog = {};
    for (const file of readdirSync(`src/locales/${language}`)) {
      catalog[file.replace(/\.json$/, '') as Namespace] = JSON.parse(
        readFileSync(`src/locales/${language}/${file}`, 'utf8')
      );
    }
    const index = buildSearchIndex((ns, key) =>
      formatMessage(language, lookupMessage(catalog, ns, key))
    );

    it(`${language}: every example chip finds something`, () => {
      const examples = lookupMessage(catalog, 'search', 'examples');
      expect(Array.isArray(examples)).toBe(true);
      for (const example of examples as string[]) {
        expect(searchPanel(example, index).length, `${language} › “${example}”`).toBeGreaterThan(0);
      }
    });

    it(`${language}: English queries still find the Bypass tool and the find-timeout setting`, () => {
      expect(searchPanel('bypass', index)[0]?.id).toBe('tool:bypass');
      expect(searchPanel('find timeout', index).map((r) => r.id)).toContain('setting:find-timeout');
    });
  }
});
