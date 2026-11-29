import type EN_PAGE from '@/locales/en/page.json';

/**
 * The `page` namespace (src/locales/<lang>/page.json): words drawn ON the page
 * or returned by content scripts. Content scripts never load catalogs — the
 * panel resolves these keys and sends the templates with the message that
 * starts a mode (see `PageText` in shared/types.ts). This module holds the key
 * lists the panel resolves; it never holds the English text itself (a
 * type-only import of the JSON adds no bytes). The content side only needs
 * {@link PageKey}, as a type, so none of this ships in the per-page picker.
 */
export type PageKey = keyof typeof EN_PAGE;

/** The Recorder's "● Recording" badge. */
export const RECORDING_PAGE_KEYS = ['recording.badge'] as const satisfies readonly PageKey[];

/** Stacking Inspector's hit-box labels. */
export const STACK_PAGE_KEYS = [
  'stack.intercepts',
  'stack.hit',
] as const satisfies readonly PageKey[];

/** Measure's distance-mode prompts. */
export const MEASURE_PAGE_KEYS = [
  'measure.clickToAnchor',
  'measure.anchored',
] as const satisfies readonly PageKey[];

/** Colour mode's contrast caveats (returned in each ColorReport). */
export const COLOR_PAGE_KEYS = [
  'color.notSrgb',
  'color.backgroundImage',
  'color.assumedWhite',
] as const satisfies readonly PageKey[];

/** Tab order's scan caveats (returned in each TabOrderScan). */
export const TAB_ORDER_PAGE_KEYS = [
  'tabOrder.coverage',
  'tabOrder.truncated',
  'tabOrder.shadowRoots',
] as const satisfies readonly PageKey[];

/** Everything a generated Flow script shows: its HUD and its step errors. */
export const FLOW_PAGE_KEYS = [
  'hud.progress',
  'hud.done',
  'hud.doneWithFailures',
  'hud.stopped',
  'hud.stoppedWithFailures',
  'hud.disabledStep',
  'hud.failed',
  'step.timeout',
  'step.buttonNotFound',
  'step.selectDisabled',
  'step.noOptions',
  'target.input',
  'target.select',
  'target.radio',
  'target.radioValue',
  'target.checkbox',
  'target.element',
] as const satisfies readonly PageKey[];
