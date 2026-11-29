import EN_ERRORS from '@/locales/en/errors.json';
import { failureFactory } from '@/shared/errors';
import type { ClearTypeId, Result } from '@/shared/types';

/** Coded, translatable failures (see src/locales/en/errors.json). */
const fail = failureFactory('errors', EN_ERRORS);

/**
 * The Site-data safety kernel. Every invariant that stops an unrecoverable
 * mistake lives here, with zero extension API calls, so it tests cleanly.
 *
 * SCOPE, DELIBERATELY: this clears the CURRENT ORIGIN only, from the page
 * itself, and asks for no new permission. It cannot touch the HTTP disk cache —
 * no extension API reads or clears that per-origin — so the honest substitute
 * is a cache-bypassing reload. Nothing here can wipe another site.
 */

/** Everything clearable from the page, in the order the UI lists it. */
export const CLEAR_TYPES: readonly ClearTypeId[] = [
  'cacheStorage',
  'serviceWorkers',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'cookies',
];

export const CLEAR_TYPE_LABELS: Record<ClearTypeId, string> = {
  cacheStorage: 'Cache Storage',
  serviceWorkers: 'Service workers',
  localStorage: 'Local storage',
  sessionStorage: 'Session storage',
  indexedDB: 'IndexedDB',
  cookies: 'Cookies',
};

/** Re-fetch the app's assets without losing your session. */
export const PRESET_BUST_CACHE: readonly ClearTypeId[] = ['cacheStorage', 'serviceWorkers'];

/** Everything — the first-run / onboarding flow. Logs you out. */
export const PRESET_FRESH_VISITOR: readonly ClearTypeId[] = CLEAR_TYPES;

/** Types that end the user's session or lose entered data — these arm the confirm. */
const SESSION_DESTROYING: readonly ClearTypeId[] = [
  'cookies',
  'localStorage',
  'indexedDB',
  'sessionStorage',
];

/** Does this selection risk logging the user out or losing local data? */
export function isSessionDestroying(types: readonly ClearTypeId[]): boolean {
  return types.some((t) => SESSION_DESTROYING.includes(t));
}

/** What actually gets cleared, after validation. */
export interface ClearPlan {
  readonly origin: string;
  readonly types: readonly ClearTypeId[];
}

const CLEAR_TYPE_SET = new Set<string>(CLEAR_TYPES);

/**
 * Validate a clear request. Rejects an empty selection and anything not in
 * CLEAR_TYPES, so an unknown type can never reach the injected function.
 */
export function buildClearPlan(origin: string, types: readonly ClearTypeId[]): Result<ClearPlan> {
  const normalized = normalizeOrigin(origin);
  if (!normalized.ok) return normalized;
  if (types.length === 0) return fail('siteData.nothingSelected');

  const unknown = types.filter((t) => !CLEAR_TYPE_SET.has(t));
  if (unknown.length > 0) {
    return fail('siteData.unknownTypes', { types: unknown.join(', ') });
  }
  // Preserve CLEAR_TYPES order and drop duplicates, so the plan is canonical.
  return {
    ok: true,
    value: { origin: normalized.value, types: CLEAR_TYPES.filter((t) => types.includes(t)) },
  };
}

/**
 * Allowlist by PROTOCOL, never by testing `.origin === 'null'` — a blob: or
 * sandboxed document's `.origin` differs between Chrome and happy-dom, so an
 * origin test passes locally and behaves differently in the browser.
 */
export function normalizeOrigin(input: string): Result<string> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return fail('siteData.invalidUrl');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return fail('siteData.httpOnly', { protocol: url.protocol });
  }
  return { ok: true, value: url.origin };
}

/**
 * The notices `describePlan` strings together, as stable ids, in order: what is
 * cleared, then the two surprises, then the HTTP-cache caveat. The UI renders
 * these in its own language; `describePlan` is the English rendering.
 */
export type PlanNotice = 'clear' | 'httpOnlyCookies' | 'signsOut' | 'httpCacheUntouched';

export function planNotices(plan: ClearPlan): PlanNotice[] {
  const notices: PlanNotice[] = ['clear'];
  if (plan.types.includes('cookies')) notices.push('httpOnlyCookies');
  if (isSessionDestroying(plan.types)) notices.push('signsOut');
  notices.push('httpCacheUntouched');
  return notices;
}

const PLAN_NOTICE_TEXT: Record<Exclude<PlanNotice, 'clear'>, string> = {
  httpOnlyCookies:
    'Cookies marked HttpOnly cannot be removed from the page and will be left behind — they are invisible to any script.',
  signsOut: 'This will most likely sign you out of this site.',
  httpCacheUntouched:
    'The browser HTTP cache is not touched: Chrome exposes no way for an extension to clear it for one origin. Use Clear + hard reload to bypass it instead.',
};

/**
 * The sentence the user reads before destroying something. Unit-tested verbatim
 * because it is the last line of defence — the two surprises below belong here,
 * not in a footnote nobody opens.
 */
export function describePlan(plan: ClearPlan): string {
  return planNotices(plan)
    .map((notice) =>
      notice === 'clear'
        ? `Clear ${plan.types.map((t) => CLEAR_TYPE_LABELS[t]).join(', ')} for ${plan.origin}.`
        : PLAN_NOTICE_TEXT[notice]
    )
    .join(' ');
}

/** A byte count scaled to its display unit (1024-based), before any formatting. */
export interface ScaledBytes {
  readonly value: number;
  readonly unit: 'byte' | 'kilobyte' | 'megabyte' | 'gigabyte' | 'terabyte';
  /** Decimal places to show: one below 10 of a scaled unit, none otherwise (and for bytes). */
  readonly fractionDigits: 0 | 1;
}

/** Scale `bytes` to B/KB/MB/GB/TB the way DevTools does; null when unknown. */
export function scaleBytes(bytes: number | null): ScaledBytes | null {
  if (bytes === null || !Number.isFinite(bytes)) return null;
  if (bytes < 1024)
    return { value: Math.max(0, Math.round(bytes)), unit: 'byte', fractionDigits: 0 };
  const units = ['kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return value < 10
    ? { value, unit: units[unit] ?? 'terabyte', fractionDigits: 1 }
    : { value: Math.round(value), unit: units[unit] ?? 'terabyte', fractionDigits: 0 };
}

const UNIT_SYMBOLS: Record<ScaledBytes['unit'], string> = {
  byte: 'B',
  kilobyte: 'KB',
  megabyte: 'MB',
  gigabyte: 'GB',
  terabyte: 'TB',
};

/** Human byte size. Uses KB/MB/GB (1024-based), matching what DevTools shows. */
export function formatBytes(bytes: number | null): string {
  const scaled = scaleBytes(bytes);
  if (scaled === null) return 'unknown';
  return `${scaled.value.toFixed(scaled.fractionDigits)} ${UNIT_SYMBOLS[scaled.unit]}`;
}
