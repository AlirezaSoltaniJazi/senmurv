import { PANEL_TABS } from '@/shared/panel-tabs';
import type { PanelTabKey } from '@/shared/panel-tabs';
import { SETTINGS, settingsSectionLabel } from '@/shared/settings-index';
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
  /** Where it lives, shown as a badge: "Tab", "Tool", "Settings › Flow". */
  readonly context: string;
  /** One-line description shown under the title. */
  readonly description: string;
  /** Extra lowercase text that matches but isn't shown (guide bullets, kind words). */
  readonly keywords: string;
}

/**
 * Every searchable thing in the panel — tabs (with their Guide bullets as
 * keywords), Tools, and Settings — built from the same registries the nav,
 * Tools launcher and Settings tab render from. The Search tab itself is left
 * out: it is where the user already is.
 */
export function buildSearchIndex(): SearchEntry[] {
  const tabs: SearchEntry[] = PANEL_TABS.filter((t) => t.key !== 'search').map((t) => ({
    id: `tab:${t.key}`,
    target: { kind: 'tab', tab: t.key },
    icon: t.icon,
    title: t.label,
    context: 'Tab',
    description: t.summary,
    keywords: `tab ${t.items.join(' ')}`.toLowerCase(),
  }));
  const tools: SearchEntry[] = TOOLS.filter((t) => t.isReady).map((t) => ({
    id: `tool:${t.key}`,
    target: { kind: 'tool', tool: t.key },
    icon: t.icon,
    title: t.label,
    context: 'Tool',
    description: t.blurb,
    keywords: 'tool tools',
  }));
  const settings: SearchEntry[] = Object.values(SETTINGS).map((s) => ({
    id: `setting:${s.id}`,
    target: { kind: 'setting', section: s.section, setting: s.id },
    icon: '⚙️',
    title: s.label,
    context: `Settings › ${settingsSectionLabel(s.section)}`,
    description: s.hint,
    keywords: `setting settings preference ${settingsSectionLabel(s.section)}`.toLowerCase(),
  }));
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
export function scoreEntry(entry: SearchEntry, tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const title = entry.title.toLowerCase();
  const haystack = `${title} ${entry.context.toLowerCase()} ${entry.description.toLowerCase()} ${entry.keywords}`;
  if (!tokens.every((t) => haystack.includes(t))) return 0;

  const phrase = tokens.join(' ');
  if (title === phrase) return 1000;
  let score = 0;
  if (title.startsWith(phrase)) score += 500;
  const titleWords = title.split(/[^a-z0-9]+/).filter(Boolean);
  // A query made only of kind words ("tools") is a real search for those titles.
  const hasSubject = tokens.some((t) => KIND_WORDS[t] === undefined);
  for (const t of tokens) {
    const kind = KIND_WORDS[t];
    if (hasSubject && kind !== undefined) {
      score += kind === entry.target.kind ? 10 : 0;
      continue;
    }
    if (titleWords.some((w) => w.startsWith(t))) score += 100;
    else if (title.includes(t)) score += 50;
    else if (entry.description.toLowerCase().includes(t)) score += 5;
    else score += 1;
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
