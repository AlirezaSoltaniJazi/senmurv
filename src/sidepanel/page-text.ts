import { useMemo } from 'react';
import type { PageKey } from '@/shared/page-text';
import type { PageText } from '@/shared/types';
import { useI18n, useT } from '@/sidepanel/i18n';

/**
 * The `page` templates for `keys` in the UI language, plus its direction — what
 * the panel sends with a message that starts an in-page mode (or bakes into a
 * Flow script), since content scripts load no catalogs. Placeholders are left
 * unfilled; the page fills them. Pass a module-level constant for `keys` so the
 * result stays referentially stable until the language changes.
 */
export function usePageText(keys: readonly PageKey[]): PageText {
  const t = useT('page');
  const { dir } = useI18n();
  return useMemo(() => {
    const labels: Record<string, string> = {};
    for (const key of keys) labels[key] = t(key);
    return { dir, labels };
  }, [t, dir, keys]);
}
