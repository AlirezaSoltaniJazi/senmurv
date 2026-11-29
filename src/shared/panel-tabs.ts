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
    label: 'Data',
    icon: '🎲',
    summary: 'Realistic, locale-aware test data you can copy straight into a form.',
    items: [
      'First / last name, email, phone, address, postal code, region/county and date of birth.',
      'Switch country/locale; the data follows its formats (phone, postcode, region).',
      'Toggle the phone country code on or off.',
      'Random number with a configurable digit count (default set in Settings › Data).',
      'Copy any single field, or Regenerate for a fresh person.',
    ],
  },
  {
    key: 'locator',
    label: 'Locator',
    icon: '🎯',
    summary: 'Pick an element on the page and get ranked, copy-ready locators.',
    items: [
      'Pick an element: hover highlights it, click captures it.',
      'Locators ranked data-testid › id › role + name › CSS › XPath, each with a live match count.',
      'Copy-ready snippets for Playwright, WebdriverIO, Cypress, Selenium and Robot Framework.',
      'Test a locator: paste any CSS/XPath to count its matches and highlight every one.',
      'Add a tested locator to an Accounts draft, or apply it to a saved account.',
    ],
  },
  {
    key: 'recorder',
    label: 'Recorder',
    icon: '⏺',
    summary: 'Record or build a flow of steps, then replay it on the page.',
    items: [
      'Record clicks, inputs and selects into an editable step list, or add steps by hand.',
      'Steps: click (text or selector), fill, select, checkbox, radio, wait, wait-for-element, press key, run JS.',
      'Run, Run from any step, or Stop; an on-page popup marks each step ok / failed.',
      'Save the flow to Scripts, copy it as a script, or export it as a framework spec.',
      'Ad-hoc Insert: pick many form fields at once to fill live or add as steps.',
    ],
  },
  {
    key: 'scripts',
    label: 'Scripts',
    icon: '📝',
    summary: 'A bookmarklet manager: save, organise and run your own JavaScript in the page.',
    items: [
      'Save, edit and format scripts; group them into folders by drag and drop.',
      'Import javascript: bookmarklets and decode them back to readable code.',
      'Run a script in the page (MAIN world), optionally under an emulated region.',
      'Saved Recorder flows run with your current Flow timing settings.',
      'Customize a saved flow or fill script back in the Recorder.',
    ],
  },
  {
    key: 'accounts',
    label: 'Accounts',
    icon: '👤',
    summary: 'Saved site logins with one-click sign-in; passwords encrypted with your PIN.',
    items: [
      'Save address, username, password and the locators for each login field and button.',
      'One-click Log in: navigate, fill and submit for you.',
      'Passwords are encrypted with a 6–15 digit PIN that is never stored; stay unlocked for a set time.',
      'Default password, groups (rename / reorder), duplicate, and a hover description.',
      'Change PIN at any time.',
    ],
  },
  {
    key: 'tools',
    label: 'Tools',
    icon: '🧰',
    summary: 'Page-inspection and utility tools, from Bypass to a JWT decoder.',
    items: [
      'Pick a tool from the launcher, or search it by name.',
      'Pin your favourite tools to the top (cap set in Settings › Tools).',
      'Every tool states its own limits under its title.',
      'See the Tools section of this guide for the full list.',
    ],
  },
  {
    key: 'cookies',
    label: 'Cookies',
    icon: '🍪',
    summary: "View and edit the current site's cookies, including HttpOnly ones.",
    items: [
      'List, edit, add and delete cookies for the current site.',
      'Save value profiles for values you switch between often, and apply one in a click.',
      'Optionally reload the page after a change so the site picks it up.',
    ],
  },
  {
    key: 'storage',
    label: 'Storage',
    icon: '🗄️',
    summary: "View and edit the site's localStorage and sessionStorage.",
    items: [
      'List, edit, add and delete localStorage / sessionStorage entries.',
      'Value profiles, the same as in Cookies.',
      'Optionally reload the page after a change.',
    ],
  },
  {
    key: 'track',
    label: 'Track',
    icon: '⏱️',
    summary: 'A tagged stopwatch for logging time on QA work.',
    items: [
      'Start a task with a title and tag; pause, resume or stop. Several timers can run at once.',
      'History as a List (grouped by day with totals) or a Calendar.',
      'Edit or delete entries, and re-run a stopped task.',
      'Tag colours and names are managed in Settings › Track Tags.',
    ],
  },
  {
    key: 'mytasks',
    label: 'My Tasks',
    icon: '✅',
    summary: 'Checklist tasks with subtasks, completion % and deadlines.',
    items: [
      'Tasks with a subtask checklist and per-task / overall completion %.',
      'An exact deadline with a days-remaining badge.',
      'Start a task or subtask to begin timing it in Track.',
    ],
  },
  {
    key: 'notes',
    label: 'Notes',
    icon: '🗒️',
    summary: 'Quick free-form notes, newest first.',
    items: [
      'Optional title plus body.',
      'Drafts autosave after a short idle delay (Settings › Notes).',
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: '⚙️',
    summary: 'Panel appearance, timings and caps for every feature.',
    items: [
      'Font size presets and a fine-tune slider.',
      'Flow timings, Accounts login timings, Tools and Locator caps, Data defaults.',
      'See the Settings section of this guide for every option.',
    ],
  },
  {
    key: 'dataio',
    label: 'Export/Import',
    icon: '📦',
    summary: 'Back up or move your data between browsers as JSON.',
    items: [
      'Export or import Scripts (with folders), value profiles, query-param sets, Notes, My Tasks and Accounts.',
      'Choose individual items, and Overwrite or Keep both on a conflict.',
      'Accounts export re-asks for your PIN; importing accounts needs a PIN to be set.',
    ],
  },
  {
    key: 'search',
    label: 'Search',
    icon: '🔍',
    summary: 'Find any tab, tool or setting and jump straight to it.',
    items: [
      'Type a name or what you want to do, e.g. "bypass", "jwt", "timeout".',
      'Click a result (or use ↑ ↓ and Enter) to open it.',
      'Open it from anywhere with the 🔍 header button or Ctrl/⌘ + K.',
    ],
  },
  {
    key: 'guide',
    label: 'Guide',
    icon: '📖',
    summary: 'What every tab, tool and setting does.',
    items: ['This page. Each entry has an Open button that takes you there.'],
  },
];

/** Look up a tab descriptor; falls back to the first tab for an unknown key. */
export function findPanelTab(key: PanelTabKey): PanelTabDescriptor {
  // PANEL_TABS is a non-empty literal, but noUncheckedIndexedAccess cannot see that.
  const first = PANEL_TABS[0] as PanelTabDescriptor;
  return PANEL_TABS.find((t) => t.key === key) ?? first;
}
