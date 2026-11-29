import { PANEL_TABS } from '@/shared/panel-tabs';
import type { PanelTabKey } from '@/shared/panel-tabs';
import { EN_AS_CATALOG, lookupMessage } from '@/shared/i18n/catalog';
import { formatMessage, interpolate } from '@/shared/i18n/format';
import { SETTINGS } from '@/shared/settings-index';
import type { SettingId, SettingsSection } from '@/shared/settings-index';
import { TOOLS } from '@/shared/tools';
import type { ToolKey } from '@/shared/tools';

/** Where a search result takes the user. */
export type SearchTarget =
  | { kind: 'tab'; tab: PanelTabKey }
  | { kind: 'tool'; tool: ToolKey }
  | { kind: 'setting'; section: SettingsSection; setting: SettingId };

export interface SearchEntry {
  /** Stable, unique key (e.g. `tool:bypass`). */
  readonly id: string;
  readonly target: SearchTarget;
  readonly icon: string;
  readonly title: string;
  /** The English title when the UI language differs — scored like a title, never shown. */
  readonly titleEn?: string;
  /** Where it lives, shown as a badge: "Tab", "Tool", "Settings › Flow". */
  readonly context: string;
  /** One-line description shown under the title. */
  readonly description: string;
  /** Extra lowercase text that matches but isn't shown (guide bullets, kind words). */
  readonly keywords: string;
}

/** Translated text for one namespace/key (a list message comes back joined). */
export type SearchLookup = (ns: 'tabs' | 'tools' | 'settings' | 'search', key: string) => string;

function englishLookup(ns: 'tabs' | 'tools' | 'settings' | 'search', key: string): string {
  return formatMessage('en', lookupMessage(EN_AS_CATALOG, ns, key));
}

function englishTitle(
  shown: string,
  ns: 'tabs' | 'tools' | 'settings',
  key: string
): { titleEn?: string } {
  const en = englishLookup(ns, key);
  return en === shown ? {} : { titleEn: en };
}

/**
 * Every searchable thing in the panel — tabs (with their Guide bullets as
 * keywords), Tools, and Settings — built from the same registries the nav,
 * Tools launcher and Settings tab render from. Titles and descriptions come
 * from `lookup` (the UI language); the English text is always indexed too, so
 * an English query still finds things in a translated panel. The Search tab
 * itself is left out: it is where the user already is.
 */
export function buildSearchIndex(lookup: SearchLookup = englishLookup): SearchEntry[] {
  const both = (ns: 'tabs' | 'tools' | 'settings', key: string): string => {
    const own = lookup(ns, key);
    const en = englishLookup(ns, key);
    return (own === en ? own : `${own} ${en}`).toLowerCase();
  };
  const tabs: SearchEntry[] = PANEL_TABS.filter((t) => t.key !== 'search').map((t) => ({
    id: `tab:${t.key}`,
    target: { kind: 'tab', tab: t.key },
    icon: t.icon,
    title: lookup('tabs', `${t.key}.label`),
    ...englishTitle(lookup('tabs', `${t.key}.label`), 'tabs', `${t.key}.label`),
    context: lookup('search', 'kind.tab'),
    description: lookup('tabs', `${t.key}.summary`),
    keywords: `tab ${both('tabs', `${t.key}.label`)} ${both('tabs', `${t.key}.summary`)} ${both('tabs', `${t.key}.items`)}`,
  }));
  const tools: SearchEntry[] = TOOLS.filter((t) => t.isReady).map((t) => ({
    id: `tool:${t.key}`,
    target: { kind: 'tool', tool: t.key },
    icon: t.icon,
    title: lookup('tools', `${t.key}.label`),
    ...englishTitle(lookup('tools', `${t.key}.label`), 'tools', `${t.key}.label`),
    context: lookup('search', 'kind.tool'),
    description: lookup('tools', `${t.key}.blurb`),
    keywords: `tool tools ${both('tools', `${t.key}.label`)} ${both('tools', `${t.key}.blurb`)}`,
  }));
  const settings: SearchEntry[] = Object.values(SETTINGS).map((s) => {
    const section = lookup('settings', `section.${s.section}`);
    return {
      id: `setting:${s.id}`,
      target: { kind: 'setting', section: s.section, setting: s.id },
      icon: '⚙️',
      title: lookup('settings', `${s.id}.label`),
      ...englishTitle(lookup('settings', `${s.id}.label`), 'settings', `${s.id}.label`),
      context: interpolate(lookup('search', 'kind.setting'), { section }),
      description: lookup('settings', `${s.id}.hint`),
      keywords: `setting settings preference ${both('settings', `section.${s.section}`)} ${both('settings', `${s.id}.label`)} ${both('settings', `${s.id}.hint`)}`,
    };
  });
  return [...tabs, ...tools, ...settings];
}

function tokenize(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Words that say what KIND of thing is wanted ("bypass tool", "cookies tab")
 * rather than naming it. In a mixed query they only nudge results of that
 * kind, so "bypass tool" ranks the Bypass tool above the Tools tab.
 */
const KIND_WORDS: Readonly<Record<string, SearchTarget['kind']>> = {
  tab: 'tab',
  tabs: 'tab',
  tool: 'tool',
  tools: 'tool',
  setting: 'setting',
  settings: 'setting',
};

/**
 * Relevance of `entry` for an already-tokenized query — 0 means no match.
 * Every token must appear somewhere (title, context, description or keywords);
 * the score then favours title hits: exact title › title prefix › a title word
 * starting with a token › title substring › description-only.
 */
/** Letters and digits in any script — Persian, Arabic, accented Latin alike. */
const WORD_SPLIT = /[^\p{L}\p{N}]+/u;

/** How well `tokens` hit one title: exact › prefix › word start › substring. */
function titleScore(title: string, tokens: readonly string[], phrase: string): number {
  if (title === phrase) return 1000;
  let score = title.startsWith(phrase) ? 500 : 0;
  const words = title.split(WORD_SPLIT).filter(Boolean);
  for (const t of tokens) {
    if (words.some((w) => w.startsWith(t))) score += 100;
    else if (title.includes(t)) score += 50;
  }
  return score;
}

/**
 * Relevance of `entry` for an already-tokenized query — 0 means no match.
 * Every token must appear somewhere (title, context, description or keywords);
 * the score then favours title hits: exact title › title prefix › a title word
 * starting with a token › title substring › description-only. The English
 * title of a translated entry counts as a title too, so "bypass" ranks the
 * Bypass tool first even when the panel calls it "Omgå".
 */
export function scoreEntry(entry: SearchEntry, tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const title = entry.title.toLowerCase();
  const titleEn = entry.titleEn?.toLowerCase();
  const description = entry.description.toLowerCase();
  const haystack = `${title} ${titleEn ?? ''} ${entry.context.toLowerCase()} ${description} ${entry.keywords}`;
  if (!tokens.every((t) => haystack.includes(t))) return 0;

  // A query made only of kind words ("tools") is a real search for those titles.
  const hasSubject = tokens.some((t) => KIND_WORDS[t] === undefined);
  const subject = hasSubject ? tokens.filter((t) => KIND_WORDS[t] === undefined) : tokens;
  const phrase = tokens.join(' ');
  const subjectPhrase = subject.join(' ');

  let score = Math.max(
    titleScore(title, subject, phrase === title ? phrase : subjectPhrase),
    titleEn === undefined
      ? 0
      : titleScore(titleEn, subject, phrase === titleEn ? phrase : subjectPhrase)
  );
  if (score >= 1000) return 1000;
  for (const t of subject) {
    const inTitle = title.includes(t) || (titleEn?.includes(t) ?? false);
    if (!inTitle) score += description.includes(t) ? 5 : 1;
  }
  if (hasSubject) {
    for (const t of tokens) {
      const kind = KIND_WORDS[t];
      if (kind !== undefined) score += kind === entry.target.kind ? 10 : 0;
    }
  }
  return score;
}

const DEFAULT_INDEX = buildSearchIndex();

/**
 * Rank the index against `query`. A blank query returns nothing (the Search
 * tab shows its own hint instead). Ties keep index order: tabs, tools, settings.
 */
export function searchPanel(
  query: string,
  index: readonly SearchEntry[] = DEFAULT_INDEX,
  limit = 50
): SearchEntry[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  return index
    .map((entry, order) => ({ entry, order, score: scoreEntry(entry, tokens) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((r) => r.entry);
}
