import EN from '@/locales/en/settings.json';

/** The Settings tab's sections (one shown at a time, picked via its chip row). */
export type SettingsSection =
  'appearance' | 'flow' | 'accounts' | 'tools' | 'locator' | 'data' | 'notes' | 'tags';

export const SETTINGS_SECTIONS: readonly { key: SettingsSection; label: string }[] = [
  { key: 'appearance', label: EN['section.appearance'] },
  { key: 'flow', label: EN['section.flow'] },
  { key: 'accounts', label: EN['section.accounts'] },
  { key: 'tools', label: EN['section.tools'] },
  { key: 'locator', label: EN['section.locator'] },
  { key: 'data', label: EN['section.data'] },
  { key: 'notes', label: EN['section.notes'] },
  { key: 'tags', label: EN['section.tags'] },
];

export type SettingId =
  | 'language'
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
  language: {
    id: 'language',
    section: 'appearance',
    label: EN['language.label'],
    hint: EN['language.hint'],
  },
  'font-size': {
    id: 'font-size',
    section: 'appearance',
    label: EN['font-size.label'],
    hint: EN['font-size.hint'],
  },
  'font-scale': {
    id: 'font-scale',
    section: 'appearance',
    label: EN['font-scale.label'],
    hint: EN['font-scale.hint'],
  },
  'hud-seconds': {
    id: 'hud-seconds',
    section: 'flow',
    label: EN['hud-seconds.label'],
    hint: EN['hud-seconds.hint'],
  },
  'find-timeout': {
    id: 'find-timeout',
    section: 'flow',
    label: EN['find-timeout.label'],
    hint: EN['find-timeout.hint'],
  },
  'account-tooltip-delay': {
    id: 'account-tooltip-delay',
    section: 'accounts',
    label: EN['account-tooltip-delay.label'],
    hint: EN['account-tooltip-delay.hint'],
  },
  'navigate-timeout': {
    id: 'navigate-timeout',
    section: 'accounts',
    label: EN['navigate-timeout.label'],
    hint: EN['navigate-timeout.hint'],
  },
  'login-prefill-delay': {
    id: 'login-prefill-delay',
    section: 'accounts',
    label: EN['login-prefill-delay.label'],
    hint: EN['login-prefill-delay.hint'],
  },
  'login-error-display': {
    id: 'login-error-display',
    section: 'accounts',
    label: EN['login-error-display.label'],
    hint: EN['login-error-display.hint'],
  },
  'apply-result-display': {
    id: 'apply-result-display',
    section: 'accounts',
    label: EN['apply-result-display.label'],
    hint: EN['apply-result-display.hint'],
  },
  'max-pinned-tools': {
    id: 'max-pinned-tools',
    section: 'tools',
    label: EN['max-pinned-tools.label'],
    hint: EN['max-pinned-tools.hint'],
  },
  'tab-order-max-stops': {
    id: 'tab-order-max-stops',
    section: 'tools',
    label: EN['tab-order-max-stops.label'],
    hint: EN['tab-order-max-stops.hint'],
  },
  'logical-names-max': {
    id: 'logical-names-max',
    section: 'tools',
    label: EN['logical-names-max.label'],
    hint: EN['logical-names-max.hint'],
  },
  'site-data-confirm': {
    id: 'site-data-confirm',
    section: 'tools',
    label: EN['site-data-confirm.label'],
    hint: EN['site-data-confirm.hint'],
  },
  'match-highlight-max': {
    id: 'match-highlight-max',
    section: 'locator',
    label: EN['match-highlight-max.label'],
    hint: EN['match-highlight-max.hint'],
  },
  'locator-added-confirm': {
    id: 'locator-added-confirm',
    section: 'locator',
    label: EN['locator-added-confirm.label'],
    hint: EN['locator-added-confirm.hint'],
  },
  'random-number-length-default': {
    id: 'random-number-length-default',
    section: 'data',
    label: EN['random-number-length-default.label'],
    hint: EN['random-number-length-default.hint'],
  },
  'notes-autosave-ms': {
    id: 'notes-autosave-ms',
    section: 'notes',
    label: EN['notes-autosave-ms.label'],
    hint: EN['notes-autosave-ms.hint'],
  },
  'track-tags': {
    id: 'track-tags',
    section: 'tags',
    label: EN['track-tags.label'],
    hint: EN['track-tags.hint'],
  },
};

/** Section label for display (e.g. "Track Tags"). */
export function settingsSectionLabel(section: SettingsSection): string {
  return SETTINGS_SECTIONS.find((s) => s.key === section)?.label ?? section;
}
