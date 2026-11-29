import EN from '@/locales/en/tabs.json';

/** The side panel's top-level tabs, in nav order. */
export type PanelTabKey =
  | 'data'
  | 'locator'
  | 'recorder'
  | 'scripts'
  | 'accounts'
  | 'tools'
  | 'cookies'
  | 'storage'
  | 'track'
  | 'mytasks'
  | 'notes'
  | 'settings'
  | 'dataio'
  | 'search'
  | 'guide';

/**
 * One side-panel tab. The nav, the Guide tab and the global Search all read
 * this single registry, so a tab added here shows up in all three.
 */
export interface PanelTabDescriptor {
  readonly key: PanelTabKey;
  /** Nav button text. */
  readonly label: string;
  readonly icon: string;
  /** One line: what the tab is for. */
  readonly summary: string;
  /** Guide bullets: what you can do there. Also searched by the global Search. */
  readonly items: readonly string[];
}

export const PANEL_TABS: readonly PanelTabDescriptor[] = [
  {
    key: 'data',
    label: EN['data.label'],
    icon: '🎲',
    summary: EN['data.summary'],
    items: EN['data.items'],
  },
  {
    key: 'locator',
    label: EN['locator.label'],
    icon: '🎯',
    summary: EN['locator.summary'],
    items: EN['locator.items'],
  },
  {
    key: 'recorder',
    label: EN['recorder.label'],
    icon: '⏺',
    summary: EN['recorder.summary'],
    items: EN['recorder.items'],
  },
  {
    key: 'scripts',
    label: EN['scripts.label'],
    icon: '📝',
    summary: EN['scripts.summary'],
    items: EN['scripts.items'],
  },
  {
    key: 'accounts',
    label: EN['accounts.label'],
    icon: '👤',
    summary: EN['accounts.summary'],
    items: EN['accounts.items'],
  },
  {
    key: 'tools',
    label: EN['tools.label'],
    icon: '🧰',
    summary: EN['tools.summary'],
    items: EN['tools.items'],
  },
  {
    key: 'cookies',
    label: EN['cookies.label'],
    icon: '🍪',
    summary: EN['cookies.summary'],
    items: EN['cookies.items'],
  },
  {
    key: 'storage',
    label: EN['storage.label'],
    icon: '🗄️',
    summary: EN['storage.summary'],
    items: EN['storage.items'],
  },
  {
    key: 'track',
    label: EN['track.label'],
    icon: '⏱️',
    summary: EN['track.summary'],
    items: EN['track.items'],
  },
  {
    key: 'mytasks',
    label: EN['mytasks.label'],
    icon: '✅',
    summary: EN['mytasks.summary'],
    items: EN['mytasks.items'],
  },
  {
    key: 'notes',
    label: EN['notes.label'],
    icon: '🗒️',
    summary: EN['notes.summary'],
    items: EN['notes.items'],
  },
  {
    key: 'settings',
    label: EN['settings.label'],
    icon: '⚙️',
    summary: EN['settings.summary'],
    items: EN['settings.items'],
  },
  {
    key: 'dataio',
    label: EN['dataio.label'],
    icon: '📦',
    summary: EN['dataio.summary'],
    items: EN['dataio.items'],
  },
  {
    key: 'search',
    label: EN['search.label'],
    icon: '🔍',
    summary: EN['search.summary'],
    items: EN['search.items'],
  },
  {
    key: 'guide',
    label: EN['guide.label'],
    icon: '📖',
    summary: EN['guide.summary'],
    items: EN['guide.items'],
  },
];

/** Look up a tab descriptor; falls back to the first tab for an unknown key. */
export function findPanelTab(key: PanelTabKey): PanelTabDescriptor {
  // PANEL_TABS is a non-empty literal, but noUncheckedIndexedAccess cannot see that.
  const first = PANEL_TABS[0] as PanelTabDescriptor;
  return PANEL_TABS.find((t) => t.key === key) ?? first;
}
