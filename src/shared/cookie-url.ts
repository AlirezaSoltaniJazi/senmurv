import EN_ERRORS from '@/locales/en/errors.json';
import { failureFactory } from '@/shared/errors';
import type { Failure } from '@/shared/errors';
import type { CookieRow, CookieSameSite, Result } from '@/shared/types';

/**
 * Pure URL/attribute logic for the Cookies tab. Chrome-free so it unit-tests
 * cleanly; the `browser.cookies` calls themselves live in the service worker.
 */

/** Coded, translatable failures (see src/locales/en/errors.json). */
const fail = failureFactory('errors', EN_ERRORS);

/** Schemes browser.cookies can address. Anything else has no cookie jar to show. */
const SUPPORTED_SCHEMES = ['http:', 'https:'] as const;

/**
 * Parse a tab URL for cookie work, rejecting pages with no addressable cookie
 * store (chrome://, about:, extension pages, file://) with a message the panel
 * can show verbatim.
 */
export function parseCookieUrl(rawUrl: string): Result<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return fail('cookies.noAddress');
  }
  if (!(SUPPORTED_SCHEMES as readonly string[]).includes(url.protocol)) {
    return fail('cookies.httpOnly', { protocol: url.protocol });
  }
  return { ok: true, value: url };
}

/**
 * The URL to hand `browser.cookies` for a cookie scoped to `path`.
 *
 * Chrome matches a cookie's path as a PREFIX of the request path, so querying
 * `https://site/` never returns a cookie scoped to `/api/admin/`. Rewriting the
 * pathname is what makes such cookies reachable — the same trap phantom-mock hit
 * and regression-tested.
 */
export function urlForPath(base: URL, path?: string): string {
  if (!path) return base.origin + '/';
  const url = new URL(base.toString());
  url.pathname = path.startsWith('/') ? path : `/${path}`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

/** SameSite values in the order the editor offers them, with human labels. */
export const SAME_SITE_OPTIONS: { value: CookieSameSite; label: string }[] = [
  { value: 'unspecified', label: 'Unspecified' },
  { value: 'lax', label: 'Lax' },
  { value: 'strict', label: 'Strict' },
  { value: 'no_restriction', label: 'None (cross-site)' },
];

/**
 * Why a cookie write would be rejected by Chrome, or null when it looks valid.
 * These rules are enforced by the browser silently — surfacing them up front
 * turns a mystifying no-op into an explanation. Returned as a coded failure
 * (`error` is the English text) so the panel can show it in the UI language.
 */
export function cookieWriteWarning(
  edit: { name: string; secure: boolean; sameSite: CookieSameSite; path: string },
  url: URL
): Failure | null {
  if (edit.name.trim() === '') return fail('cookies.nameRequired');
  if (edit.sameSite === 'no_restriction' && !edit.secure) {
    return fail('cookies.sameSiteNoneNeedsSecure');
  }
  if (edit.secure && url.protocol !== 'https:') {
    return fail('cookies.secureNeedsHttps');
  }
  // Cookie name prefixes are enforced by the browser, not advisory.
  if (edit.name.startsWith('__Secure-') && !edit.secure) {
    return fail('cookies.securePrefixNeedsSecure');
  }
  if (edit.name.startsWith('__Host-')) {
    if (!edit.secure) return fail('cookies.hostPrefixNeedsSecure');
    if (edit.path !== '/') return fail('cookies.hostPrefixNeedsRootPath');
  }
  return null;
}

/** Compact, human expiry for the table: "session", "expired", "2d", "3h", "45m". */
export function describeExpiry(row: Pick<CookieRow, 'expirationDate'>, nowMs: number): string {
  if (row.expirationDate === null) return 'session';
  const secondsLeft = row.expirationDate - nowMs / 1000;
  if (secondsLeft <= 0) return 'expired';
  const days = Math.floor(secondsLeft / 86400);
  if (days >= 1) return `${days}d`;
  const hours = Math.floor(secondsLeft / 3600);
  if (hours >= 1) return `${hours}h`;
  const mins = Math.max(1, Math.floor(secondsLeft / 60));
  return `${mins}m`;
}

/** Case-insensitive match of a cookie against a search box query. */
export function matchesQuery(row: Pick<CookieRow, 'name' | 'value'>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  return row.name.toLowerCase().includes(q) || row.value.toLowerCase().includes(q);
}
