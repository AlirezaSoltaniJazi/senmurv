import { failureFactory, isCodedFailure } from '@/shared/errors';
import type { Failure } from '@/shared/errors';
import { interpolate } from '@/shared/i18n/format';
import type { MessageVars } from '@/shared/i18n/format';
import type { PageKey } from '@/shared/page-text';
import type { PageText } from '@/shared/types';

/**
 * Page-drawn text for the content script, in the panel's language.
 *
 * Content scripts load no catalogs (picker.ts parses on every page). The panel
 * sends the translated `page` templates with the message that starts a mode;
 * {@link applyPageText} keeps them here and {@link pageText} fills them in,
 * falling back to the English the caller supplies when a label is absent
 * (older callers, tests). Failures need no labels at all: they carry a
 * `page:<key>` code and the panel translates them centrally.
 */

/**
 * English for the few strings the ALWAYS-loaded picker graph needs. Kept as a
 * tiny local map instead of importing page.json (which also holds the Flow and
 * Tools text) so the per-page chunk stays small; tests/content/page-text.test.ts
 * pins every value to page.json. The lazy Tools chunk imports page.json itself.
 */
export const CONTENT_EN = {
  'recording.badge': '● Recording — Stop in the panel',
  'error.noElementForSelector': 'No element matches that selector.',
  'error.noElementOnPage': 'No element matches that selector on this page.',
  'error.toolsLoad': 'Could not load the Tools module: {detail}',
  'error.matchInactive': 'Highlighting is not active.',
  'error.matchGone': 'That match no longer exists — re-highlight the page.',
  'login.noUsernameField': 'Could not find the username field ("{query}").',
  'login.noPasswordField': 'Could not find the password field ("{query}").',
  'login.noLoginButton': 'Could not find the login button ("{query}").',
  'login.noOtpField': 'Login submitted, but could not find the OTP field ("{query}").',
  'login.noConfirmButton': 'OTP entered, but could not find the confirm button ("{query}").',
} as const satisfies Partial<Record<PageKey, string>>;

/** `fail(key, vars)` for the picker-graph failures (English `error` + `page:<key>` code). */
export const failPage = failureFactory('page', CONTENT_EN);

/**
 * Keep only well-formed parts of an untrusted {@link PageText} (it crosses the
 * message boundary): a `'ltr' | 'rtl'` dir and non-empty string labels.
 * Anything else is dropped, so a malformed payload degrades to English.
 */
export function sanitizePageText(value: unknown): PageText {
  if (typeof value !== 'object' || value === null) return {};
  const v = value as Record<string, unknown>;
  const clean: Record<string, string> = {};
  if (typeof v.labels === 'object' && v.labels !== null) {
    for (const [key, text] of Object.entries(v.labels as Record<string, unknown>)) {
      if (typeof text === 'string' && text !== '') clean[key] = text;
    }
  }
  return v.dir === 'ltr' || v.dir === 'rtl' ? { dir: v.dir, labels: clean } : { labels: clean };
}

let labels: Readonly<Record<string, string>> = {};
let dir: 'ltr' | 'rtl' = 'ltr';

/**
 * Adopt the text a mode-start message carried. Labels merge (each mode sends
 * only its own keys); an absent payload keeps what an earlier message set.
 */
export function applyPageText(text: unknown): void {
  if (text === undefined) return;
  const clean = sanitizePageText(text);
  labels = { ...labels, ...clean.labels };
  if (clean.dir) dir = clean.dir;
}

/** The translated template for `key` (or `english`), with `{placeholders}` filled. */
export function pageText(key: PageKey, english: string, vars?: MessageVars): string {
  return interpolate(labels[key] ?? english, vars);
}

/** Direction of the panel language, for containers holding {@link pageText}. */
export function pageDir(): 'ltr' | 'rtl' {
  return dir;
}

/**
 * An Error that carries a coded {@link Failure}, for code that reports by
 * throwing (the Tools-chunk functions wrapped by picker.ts's `withTools`).
 */
export class PageFailureError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure) {
    super(failure.error);
    this.failure = failure;
  }
}

/** The coded failure a {@link PageFailureError} carries, else null. */
export function failureOf(err: unknown): Failure | null {
  if (typeof err !== 'object' || err === null) return null;
  const failure = (err as { failure?: unknown }).failure;
  return isCodedFailure(failure) ? failure : null;
}
