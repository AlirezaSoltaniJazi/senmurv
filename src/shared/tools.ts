import EN from '@/locales/en/tools.json';
import type { PageMode } from '@/shared/types';

/** The sub-tools of the Tools tab. */
export type ToolKey =
  | 'bypass'
  | 'sitedata'
  | 'measure'
  | 'color'
  | 'taborder'
  | 'a11y'
  | 'font'
  | 'assert'
  | 'stack'
  | 'validation'
  | 'region'
  | 'harden'
  | 'jwt'
  | 'json'
  | 'case'
  | 'encode'
  | 'scorecard'
  | 'autorefresh'
  | 'queryparams'
  | 'logicalnames'
  | 'webapi'
  | 'bulkopen';

/**
 * One entry in the Tools launcher. `mode` is the in-page mode the shell tears
 * down when the tool unmounts — null for tools that never enter one (Bypass
 * mutates and leaves; Site data runs entirely in the service worker).
 */
export interface ToolDescriptor {
  readonly key: ToolKey;
  readonly label: string;
  /** A single glyph identifying the tool at a glance — the launcher, its
   * pinned chip and its own header all show `${icon} ${label}`. */
  readonly icon: string;
  /** Standing hint shown under the title. States the tool's real limits. */
  readonly blurb: string;
  readonly mode: PageMode | null;
  /** True when the tool needs a reachable page (blocks on chrome://, Web Store, …). */
  readonly requiresPage: boolean;
  /** False until the tool's own phase lands; the shell renders a placeholder. */
  readonly isReady: boolean;
}

/**
 * Launcher order is QA reach-frequency, not the order the tools were designed.
 * Every blurb names the tool's honest limit — these are the strings a user
 * reads before trusting a number, so they belong here, not in a doc.
 */
export const TOOLS: readonly ToolDescriptor[] = [
  {
    key: 'bypass',
    label: EN['bypass.label'],
    icon: '🔓',
    blurb: EN['bypass.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'sitedata',
    label: EN['sitedata.label'],
    icon: '🧹',
    blurb: EN['sitedata.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'measure',
    label: EN['measure.label'],
    icon: '📏',
    blurb: EN['measure.blurb'],
    mode: 'measure',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'color',
    label: EN['color.label'],
    icon: '🎨',
    blurb: EN['color.blurb'],
    mode: 'color',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'taborder',
    label: EN['taborder.label'],
    icon: '🔢',
    blurb: EN['taborder.blurb'],
    mode: 'taborder',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'a11y',
    label: EN['a11y.label'],
    icon: '♿',
    blurb: EN['a11y.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'font',
    label: EN['font.label'],
    icon: '🔤',
    blurb: EN['font.blurb'],
    mode: 'font',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'assert',
    label: EN['assert.label'],
    icon: '✅',
    blurb: EN['assert.blurb'],
    mode: 'assert',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'stack',
    label: EN['stack.label'],
    icon: '🗂️',
    blurb: EN['stack.blurb'],
    mode: 'stack',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'validation',
    label: EN['validation.label'],
    icon: '📋',
    blurb: EN['validation.blurb'],
    mode: 'validation',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'region',
    label: EN['region.label'],
    icon: '🌍',
    blurb: EN['region.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'harden',
    label: EN['harden.label'],
    icon: '🛡️',
    blurb: EN['harden.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'jwt',
    label: EN['jwt.label'],
    icon: '🔑',
    blurb: EN['jwt.blurb'],
    mode: null,
    requiresPage: false,
    isReady: true,
  },
  {
    key: 'json',
    label: EN['json.label'],
    icon: '🧾',
    blurb: EN['json.blurb'],
    mode: null,
    requiresPage: false,
    isReady: true,
  },
  {
    key: 'case',
    label: EN['case.label'],
    icon: '🔠',
    blurb: EN['case.blurb'],
    mode: null,
    requiresPage: false,
    isReady: true,
  },
  {
    key: 'encode',
    label: EN['encode.label'],
    icon: '🔁',
    blurb: EN['encode.blurb'],
    mode: null,
    requiresPage: false,
    isReady: true,
  },
  {
    key: 'scorecard',
    label: EN['scorecard.label'],
    icon: '📊',
    blurb: EN['scorecard.blurb'],
    mode: null,
    requiresPage: false,
    isReady: true,
  },
  {
    key: 'queryparams',
    label: EN['queryparams.label'],
    icon: '🔗',
    blurb: EN['queryparams.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'logicalnames',
    label: EN['logicalnames.label'],
    icon: '🏷️',
    blurb: EN['logicalnames.blurb'],
    mode: 'logicalnames',
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'webapi',
    label: EN['webapi.label'],
    icon: '📡',
    blurb: EN['webapi.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
  {
    key: 'bulkopen',
    label: EN['bulkopen.label'],
    icon: '📑',
    blurb: EN['bulkopen.blurb'],
    mode: null,
    requiresPage: false,
    isReady: true,
  },
  {
    key: 'autorefresh',
    label: EN['autorefresh.label'],
    icon: '🔄',
    blurb: EN['autorefresh.blurb'],
    mode: null,
    requiresPage: true,
    isReady: true,
  },
];

/** Look up a descriptor by key; falls back to the first tool for an unknown key. */
export function findTool(key: ToolKey): ToolDescriptor {
  // TOOLS is a non-empty literal, but noUncheckedIndexedAccess cannot see that.
  const first = TOOLS[0] as ToolDescriptor;
  return TOOLS.find((t) => t.key === key) ?? first;
}

/**
 * Keep only entries that are still real ToolKeys — drops a stale key left
 * over from a renamed/removed tool. Storage only validates shape (see
 * readPinnedTools in shared/storage.ts); this is where a persisted pinned-
 * tools list gets checked against the actual registry.
 */
export function validPinnedTools(keys: readonly string[]): ToolKey[] {
  const validKeys = new Set<string>(TOOLS.map((t) => t.key));
  return keys.filter((k): k is ToolKey => validKeys.has(k));
}

/** Whether a tool's label or blurb matches a launcher search query. Blank query matches everything. */
export function matchesToolQuery(
  tool: Pick<ToolDescriptor, 'label' | 'blurb'>,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  return tool.label.toLowerCase().includes(q) || tool.blurb.toLowerCase().includes(q);
}

/**
 * Toggle `key` in a pinned-tools list: unpins if already pinned, else pins —
 * unless `pinned` is already at `max`, in which case adding is a no-op (same
 * array reference back, so callers can detect it with `next === pinned`).
 */
export function togglePinned(pinned: ToolKey[], key: ToolKey, max: number): ToolKey[] {
  if (pinned.includes(key)) return pinned.filter((k) => k !== key);
  if (pinned.length >= max) return pinned;
  return [...pinned, key];
}
