import { interpolate } from '@/shared/i18n/format';
import type { MessageVars } from '@/shared/i18n/format';

/**
 * A failure carrying a stable, translatable code next to its English text.
 * `code` is `<namespace>:<key>` into src/locales/<lang>/<namespace>.json; the
 * side panel turns it into the UI language (see `setErrorLocalizer` in
 * shared/messages.ts), and anything that can't (logs, tests, other callers)
 * still has the English `error`.
 */
export interface Failure {
  ok: false;
  error: string;
  code: string;
  vars?: MessageVars;
}

/**
 * Build a `fail(key, vars)` for one error namespace from its English catalog.
 * Each module imports ONLY its own small JSON — never the full catalog set —
 * so the service worker and content scripts don't bundle every language file.
 *
 *   import EN from '@/locales/en/errors.json';
 *   const fail = failureFactory('errors', EN);
 *   return fail('noActiveTab');
 */
export function failureFactory<C extends Readonly<Record<string, string>>>(
  namespace: string,
  english: C
): (key: keyof C & string, vars?: MessageVars) => Failure {
  return (key, vars) => {
    const failure: Failure = {
      ok: false,
      error: interpolate(english[key] ?? key, vars),
      code: `${namespace}:${key}`,
    };
    if (vars) failure.vars = vars;
    return failure;
  };
}

/** Type guard: a `{ ok: false, error, code }` result from {@link failureFactory}. */
export function isCodedFailure(value: unknown): value is Failure {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return v.ok === false && typeof v.error === 'string' && typeof v.code === 'string';
}

/** Split `<namespace>:<key>`; null when the code has no namespace. */
export function parseErrorCode(code: string): { namespace: string; key: string } | null {
  const at = code.indexOf(':');
  if (at <= 0) return null;
  return { namespace: code.slice(0, at), key: code.slice(at + 1) };
}
