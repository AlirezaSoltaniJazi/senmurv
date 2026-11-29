import type { ReactElement } from 'react';
import { FRAMEWORK_LABELS, FRAMEWORKS } from '@/shared/constants';
import type { Framework, LocatorKind, LocatorStrategy, LocatorSuggestion } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';
import { CopyButton } from './CopyButton';

/**
 * The ranked-locator list, extracted from LocatorTab so every Tools sub-tool
 * can emit copy-ready locators for the element it acted on without restating
 * the markup. Keep the DOM identical to what LocatorTab rendered — the styling
 * for `.locator-card` / `.snippet-list` depends on this exact shape.
 */

/** A framework filter, `all` to show every snippet, or `general` for just the
 *  plain locator value (css/xpath/role/etc.) with no framework-specific code. */
export type FrameworkFilter = Framework | 'all' | 'general';

const FRAMEWORK_FILTERS: FrameworkFilter[] = ['all', 'general', ...FRAMEWORKS];

/**
 * Strategies whose `shared/locators.ts` label is natural language — shown via
 * `strategy.<id>` in the `locator` catalog. The rest (`data-testid`, `id`,
 * `name`, `aria-label`, `role=…`, `class`) are attribute / ARIA names and stay
 * verbatim. `shared/locators.ts` keeps its English labels (tests depend on them).
 */
const TRANSLATED_STRATEGIES: ReadonlySet<LocatorStrategy> = new Set<LocatorStrategy>([
  'formControl',
  'attr',
  'text',
  'linkText',
  'partialLinkText',
  'css',
  'xpath',
  'xpathAbsolute',
]);

/** The display label for a suggestion, translated where it is not a technical token. */
function strategyLabel(s: LocatorSuggestion, t: TFunction<'locator'>): string {
  if (s.strategy === 'relative') {
    // `relative (<position>)` — the position is Selenium's RelativeLocator
    // method name (above/below/toLeftOf/toRightOf), kept verbatim.
    const position = /\((\w+)\)/.exec(s.label)?.[1];
    return position ? t('strategy.relative', { position }) : s.label;
  }
  return TRANSLATED_STRATEGIES.has(s.strategy) ? t.dyn(`strategy.${s.strategy}`) : s.label;
}

/** Live match count for a locator: unique / no match / N matches. */
export function CountBadge({ count }: { count: number | undefined }): ReactElement | null {
  const t = useT('locator');
  if (count === undefined) return null;
  if (count === 1) return <span className="count unique">{t('count.unique')}</span>;
  if (count === 0) return <span className="count none">{t('count.none')}</span>;
  return <span className="count many">{t('count.many', { count })}</span>;
}

/** The framework filter chip row. */
export function FrameworkChips({
  filter,
  onChange,
}: {
  filter: FrameworkFilter;
  onChange: (filter: FrameworkFilter) => void;
}): ReactElement {
  const t = useT('locator');
  return (
    <div className="chips">
      {FRAMEWORK_FILTERS.map((f) => (
        <button
          key={f}
          type="button"
          className={filter === f ? 'chip active' : 'chip'}
          onClick={() => onChange(f)}
        >
          {f === 'all'
            ? t('filter.all')
            : f === 'general'
              ? t('filter.general')
              : (FRAMEWORK_LABELS[f] ?? f)}
        </button>
      ))}
    </div>
  );
}

/** Ranked locator suggestions, each with its per-framework snippets. */
export function LocatorSuggestions({
  suggestions,
  filter,
  onTest,
}: {
  suggestions: LocatorSuggestion[];
  filter: FrameworkFilter;
  /** Fill "Test a locator" with this suggestion's query/kind and run it
   *  immediately. Omitted for a suggestion with no runnable `testQuery`
   *  (e.g. `roleName`'s accessible name, or the Selenium-only `relative`
   *  strategy, which has no CSS/XPath form at all). */
  onTest?: (query: string, kind: LocatorKind) => void;
}): ReactElement {
  const t = useT('locator');
  return (
    <ul className="locator-list">
      {suggestions.map((s) => {
        const showGeneral = filter === 'all' || filter === 'general';
        const shown =
          filter === 'general'
            ? []
            : filter === 'all'
              ? s.snippets
              : s.snippets.filter((sn) => sn.framework === filter);
        const canTest = onTest !== undefined && s.testQuery !== undefined && s.kind !== undefined;
        return (
          <li key={`${s.strategy}-${s.value}`} className="locator-card">
            <div className="locator-head">
              <span className="locator-label">{strategyLabel(s, t)}</span>
              {s.recommended && <span className="badge">{t('recommended')}</span>}
              <CountBadge count={s.matchCount} />
              <span className={`quality q-${s.quality}`}>{t(`quality.${s.quality}`)}</span>
            </div>
            {showGeneral && (
              <div className="locator-value">
                <code dir="ltr">{s.value}</code>
                {canTest && (
                  <button
                    type="button"
                    title={t('test.suggestionTitle')}
                    onClick={() => onTest(s.testQuery!, s.kind!)}
                  >
                    {t('test.button')}
                  </button>
                )}
                <CopyButton text={s.value} />
              </div>
            )}
            {shown.length > 0 && (
              <ul className="snippet-list">
                {shown.map((sn) => (
                  <li key={`${sn.framework}-${sn.label}`} className="snippet-row">
                    <div className="snippet-head">
                      <span className="snippet-fw">
                        {FRAMEWORK_LABELS[sn.framework] ?? sn.framework}
                      </span>
                      <span className="snippet-label" dir="ltr">
                        {sn.label}
                      </span>
                      <CopyButton text={sn.code} />
                    </div>
                    <code className="snippet-code" dir="ltr">
                      {sn.code}
                    </code>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
