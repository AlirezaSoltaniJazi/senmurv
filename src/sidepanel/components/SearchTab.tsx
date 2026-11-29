import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { lookupMessage } from '@/shared/i18n/catalog';
import { formatMessage } from '@/shared/i18n/format';
import { buildSearchIndex, searchPanel } from '@/shared/search';
import type { SearchTarget } from '@/shared/search';
import { useI18n, useT } from '@/sidepanel/i18n';

interface Props {
  /** Open what a result points at (switch tab / open tool / focus setting). */
  onNavigate: (target: SearchTarget) => void;
}

/** Global search over every tab, tool and setting; Enter or click jumps there. */
export function SearchTab({ onNavigate }: Props): ReactElement {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const t = useT('search');
  const { language, catalog } = useI18n();
  // The index is rebuilt per language: titles/descriptions in the UI language,
  // with the English text kept as hidden keywords.
  const index = useMemo(
    () => buildSearchIndex((ns, key) => formatMessage(language, lookupMessage(catalog, ns, key))),
    [language, catalog]
  );
  const results = searchPanel(query, index);

  // Opening the tab (header 🔍, Ctrl/⌘+K, nav) lands the caret in the box.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Keep the ↑/↓-highlighted row in view as it moves.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('.tool-row.active')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function changeQuery(next: string): void {
    setQuery(next);
    setActive(0);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      const hit = results[active];
      if (hit) {
        e.preventDefault();
        onNavigate(hit.target);
      }
    } else if (e.key === 'Escape' && query !== '') {
      e.preventDefault();
      changeQuery('');
    }
  }

  return (
    <div className="tab">
      <input
        ref={inputRef}
        className="name-input search-input"
        type="search"
        placeholder={t('placeholder')}
        aria-label={t('placeholder')}
        aria-controls="search-results"
        value={query}
        onChange={(e) => changeQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />

      {query.trim() === '' ? (
        <>
          <p className="hint">
            {t.rich('intro', {
              up: <kbd>↑</kbd>,
              down: <kbd>↓</kbd>,
              enter: <kbd>Enter</kbd>,
              shortcut: (
                <>
                  <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd>
                </>
              ),
            })}
          </p>
          <div className="chips">
            {t.list('examples').map((ex) => (
              <button key={ex} type="button" className="chip" onClick={() => changeQuery(ex)}>
                {ex}
              </button>
            ))}
          </div>
        </>
      ) : results.length === 0 ? (
        <p className="hint">{t('noMatch', { query: query.trim() })}</p>
      ) : (
        <>
          <p className="hint" aria-live="polite">
            {t('results', { count: results.length })}
          </p>
          <ul className="tool-list" id="search-results" ref={listRef}>
            {results.map((r, i) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={i === active ? 'tool-row active' : 'tool-row'}
                  onClick={() => onNavigate(r.target)}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="tool-row-name">
                    {r.icon} {r.title}
                    <span className="search-context">{r.context}</span>
                  </span>
                  <span className="tool-row-blurb search-desc">{r.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
