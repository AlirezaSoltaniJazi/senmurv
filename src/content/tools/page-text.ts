import EN_PAGE from '@/locales/en/page.json';
import { pageText } from '@/content/page-text';
import { failureFactory } from '@/shared/errors';
import type { MessageVars } from '@/shared/i18n/format';
import type { PageKey } from '@/shared/page-text';

/**
 * Page text for the lazy Tools chunk. Unlike the always-injected picker graph
 * (which keeps a tiny local English map), this chunk loads on demand, so it can
 * take its English straight from page.json — the source of truth.
 */

/** `fail(key, vars)` for Tools-chunk failures (English `error` + `page:<key>` code). */
export const failTool = failureFactory('page', EN_PAGE);

/** The panel-supplied translation of `key`, else its English, placeholders filled. */
export function toolText(key: PageKey, vars?: MessageVars): string {
  return pageText(key, EN_PAGE[key], vars);
}
