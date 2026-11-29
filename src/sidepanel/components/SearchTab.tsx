import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { searchPanel } from '@/shared/search';
import type { SearchTarget } from '@/shared/search';

interface Props {
  /** Open what a result points at (switch tab / open tool / focus setting). */
  onNavigate: (target: SearchTarget) => void;
}

const EXAMPLES = ['bypass', 'jwt', 'timeout', 'cookie', 'export', 'random number'];

/** Global search over every tab, tool and setting; Enter or click jumps there. */
export function SearchTab({ onNavigate }: Props): ReactElement {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const results = searchPanel(query);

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
        placeholder="Search tabs, tools and settings…"
        aria-label="Search tabs, tools and settings"
        aria-controls="search-results"
        value={query}
        onChange={(e) => changeQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />

      {query.trim() === '' ? (
        <>
          <p className="hint">
            Find any tab, tool or setting and jump straight to it. Use <kbd>↑</kbd> <kbd>↓</kbd> and{' '}
            <kbd>Enter</kbd>, or click a result. Open search from anywhere with <kbd>Ctrl</kbd>/
            <kbd>⌘</kbd> + <kbd>K</kbd>.
          </p>
          <div className="chips">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="chip" onClick={() => changeQuery(ex)}>
                {ex}
              </button>
            ))}
          </div>
        </>
      ) : results.length === 0 ? (
        <p className="hint">Nothing matches “{query.trim()}”.</p>
      ) : (
        <>
          <p className="hint" aria-live="polite">
            {results.length} result{results.length === 1 ? '' : 's'}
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
