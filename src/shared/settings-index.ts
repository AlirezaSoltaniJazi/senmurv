/** The Settings tab's sections (one shown at a time, picked via its chip row). */
export type SettingsSection =
  'appearance' | 'flow' | 'accounts' | 'tools' | 'locator' | 'data' | 'notes' | 'tags';

export const SETTINGS_SECTIONS: readonly { key: SettingsSection; label: string }[] = [
  { key: 'appearance', label: 'Appearance' },
  { key: 'flow', label: 'Flow' },
  { key: 'accounts', label: 'Accounts' },
  { key: 'tools', label: 'Tools' },
  { key: 'locator', label: 'Locator' },
  { key: 'data', label: 'Data' },
  { key: 'notes', label: 'Notes' },
  { key: 'tags', label: 'Track Tags' },
];

export type SettingId =
  | 'font-size'
  | 'font-scale'
  | 'hud-seconds'
  | 'find-timeout'
  | 'account-tooltip-delay'
  | 'navigate-timeout'
  | 'login-prefill-delay'
  | 'login-error-display'
  | 'apply-result-display'
  | 'max-pinned-tools'
  | 'tab-order-max-stops'
  | 'logical-names-max'
  | 'site-data-confirm'
  | 'match-highlight-max'
  | 'locator-added-confirm'
  | 'random-number-length-default'
  | 'notes-autosave-ms'
  | 'track-tags';

/** One setting's copy. `id` is also the DOM anchor Settings scrolls to. */
export interface SettingEntry {
  readonly id: SettingId;
  readonly section: SettingsSection;
  readonly label: string;
  readonly hint: string;
}

/**
 * Every setting's label + hint, in Settings-tab order. The Settings tab renders
 * its copy from here and the global Search indexes it, so the two never drift.
 */
export const SETTINGS: Readonly<Record<SettingId, SettingEntry>> = {
  'font-size': {
    id: 'font-size',
    section: 'appearance',
    label: 'Font size',
    hint: 'Small / Medium / Large / X-Large presets for the whole panel.',
  },
  'font-scale': {
    id: 'font-scale',
    section: 'appearance',
    label: 'Fine-tune',
    hint: 'Presets are one click; the slider fine-tunes exact scale. Applies here and in the full-page view.',
  },
  'hud-seconds': {
    id: 'hud-seconds',
    section: 'flow',
    label: 'Run popup auto-close (seconds)',
    hint: 'How long the on-page "Senmurv flow" popup stays after a flow finishes, before it disappears.',
  },
  'find-timeout': {
    id: 'find-timeout',
    section: 'flow',
    label: 'Element find timeout (seconds)',
    hint: 'How long each flow step waits for its element before giving up (a "Wait for element" step with its own timeout still wins). Applies to Recorder runs and to flows saved in Scripts.',
  },
  'account-tooltip-delay': {
    id: 'account-tooltip-delay',
    section: 'accounts',
    label: 'Description tooltip delay (seconds)',
    hint: 'How long the mouse must hover a saved account before its description tooltip appears.',
  },
  'navigate-timeout': {
    id: 'navigate-timeout',
    section: 'accounts',
    label: 'Login navigate timeout (seconds)',
    hint: 'How long one-click login waits for the address to finish loading before giving up.',
  },
  'login-prefill-delay': {
    id: 'login-prefill-delay',
    section: 'accounts',
    label: 'Login pre-fill delay (seconds)',
    hint: "How long one-click login waits after the page loads before filling the form — some SPAs render the login form before it's actually interactive.",
  },
  'login-error-display': {
    id: 'login-error-display',
    section: 'accounts',
    label: 'Login error banner (seconds)',
    hint: 'How long a login-error message stays visible before it auto-dismisses.',
  },
  'apply-result-display': {
    id: 'apply-result-display',
    section: 'accounts',
    label: '"Apply to group(s)" result banner (seconds)',
    hint: 'How long the Apply-to-group(s) outcome message stays visible before it clears.',
  },
  'max-pinned-tools': {
    id: 'max-pinned-tools',
    section: 'tools',
    label: 'Max pinned tools',
    hint: 'How many tools can be pinned to the top of the Tools launcher at once.',
  },
  'tab-order-max-stops': {
    id: 'tab-order-max-stops',
    section: 'tools',
    label: 'Tab order scan cap',
    hint: 'Safety cap on how many stops the Tab Order tool scans before giving up.',
  },
  'logical-names-max': {
    id: 'logical-names-max',
    section: 'tools',
    label: 'Logical names draw cap',
    hint: 'Cap on how many Dynamics/Power Apps field labels the Logical Names tool draws.',
  },
  'site-data-confirm': {
    id: 'site-data-confirm',
    section: 'tools',
    label: 'Clear Site Data confirm window (seconds)',
    hint: 'How long the "click again to confirm" window stays armed before it resets.',
  },
  'match-highlight-max': {
    id: 'match-highlight-max',
    section: 'locator',
    label: 'Highlight-all-matches draw cap',
    hint: 'Cap on how many matches the Locator tab draws when highlighting every match of a selector.',
  },
  'locator-added-confirm': {
    id: 'locator-added-confirm',
    section: 'locator',
    label: '"Added!" confirmation (seconds)',
    hint: 'How long the Locator tab\'s "Added to account" confirmation stays visible.',
  },
  'random-number-length-default': {
    id: 'random-number-length-default',
    section: 'data',
    label: 'Default random number length (digits)',
    hint: "Digit count the Data tab's random number field starts at on a fresh visit.",
  },
  'notes-autosave-ms': {
    id: 'notes-autosave-ms',
    section: 'notes',
    label: 'Draft autosave delay (ms)',
    hint: 'How long a title/body field must sit idle before an in-progress draft autosaves.',
  },
  'track-tags': {
    id: 'track-tags',
    section: 'tags',
    label: 'Track tags',
    hint: 'Rename, recolour or delete the tags used by the Track tab.',
  },
};

/** Section label for display (e.g. "Track Tags"). */
export function settingsSectionLabel(section: SettingsSection): string {
  return SETTINGS_SECTIONS.find((s) => s.key === section)?.label ?? section;
}
