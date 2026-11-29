import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import {
  formatJson,
  JSON_FORMAT_ERRORS,
  jsonKind,
  minifyJson,
  parseJson,
} from '@/shared/tools/json-format';
import type { JsonKind } from '@/shared/tools/json-format';
import type { Result } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';

const SAMPLE =
  '{"name":"Ada Lovelace","age":36,"skills":["maths","code"],"active":true,"meta":{"id":1,"tags":null}}';

/** Ordered [key, value] pairs of an object/array; empty for a primitive. */
function entriesOf(value: unknown): [string, unknown][] {
  if (Array.isArray(value)) return value.map((v, i) => [String(i), v] as [string, unknown]);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>);
  }
  return [];
}

/** One-line summary of a branch node, e.g. "{} 3 keys" / "[] 2 items". */
function summarize(t: TFunction<'tool-json'>, value: unknown, kind: JsonKind): string {
  const count = entriesOf(value).length;
  return kind === 'array'
    ? `[ ] ${t('summary.items', { count })}`
    : `{ } ${t('summary.keys', { count })}`;
}

/** The module's own errors translate by code; a `JSON.parse` message is shown as-is. */
function errorText(t: TFunction<'tool-json'>, message: string): string {
  if (message === JSON_FORMAT_ERRORS.empty) return t('error.empty');
  if (message === JSON_FORMAT_ERRORS.invalid) return t('error.invalid');
  return message;
}

/** Display text for a primitive leaf (strings keep their quotes). */
function leafText(value: unknown, kind: JsonKind): string {
  if (kind === 'string') return JSON.stringify(value);
  if (kind === 'null') return 'null';
  return String(value);
}

/** One node of the collapsible tree; branches recurse, leaves render inline. */
function TreeNode({
  label,
  value,
  depth,
}: {
  label: string | null;
  value: unknown;
  depth: number;
}): ReactElement {
  const t = useT('tool-json');
  const kind = jsonKind(value);
  const branch = kind === 'object' || kind === 'array';
  // Open the first two levels by default; deeper stays collapsed for big trees.
  const [open, setOpen] = useState(depth < 2);
  const pad = { paddingLeft: `${depth * 12}px` };

  if (!branch) {
    return (
      <div className="json-node" style={pad}>
        {label !== null && <span className="json-key">{label}:</span>}
        <span className={`json-leaf json-${kind}`}>{leafText(value, kind)}</span>
      </div>
    );
  }

  const entries = entriesOf(value);
  return (
    <div className="json-branch">
      <button
        type="button"
        className="json-toggle"
        style={pad}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="json-caret">{open ? '▾' : '▸'}</span>
        {label !== null && <span className="json-key">{label}:</span>}
        <span className="json-summary">{summarize(t, value, kind)}</span>
      </button>
      {open &&
        (entries.length === 0 ? (
          <div className="json-node" style={{ paddingLeft: `${(depth + 1) * 12}px` }}>
            <span className="dim">{kind === 'array' ? t('emptyArray') : t('emptyObject')}</span>
          </div>
        ) : (
          entries.map(([k, v]) => <TreeNode key={k} label={k} value={v} depth={depth + 1} />)
        ))}
    </div>
  );
}

export function JsonFormatterTool(): ReactElement {
  const t = useT('tool-json');
  const tc = useT('common');
  const [input, setInput] = useState('');
  const [view, setView] = useState<'text' | 'tree'>('text');

  const parsed = useMemo(() => (input.trim() === '' ? null : parseJson(input)), [input]);
  // Derived from the already-parsed value, not re-parsed from `input` — the
  // "Formatted" view previously ran a second full JSON.parse of the same
  // text on every keystroke (formatJson() does its own internal parseJson()
  // call), doubling the parse cost for a large pasted payload.
  const formatted = useMemo<Result<string> | null>(() => {
    if (parsed === null || !parsed.ok) return null;
    return { ok: true, value: JSON.stringify(parsed.value, null, 2) };
  }, [parsed]);

  // Replace the textarea with a transformed version (pretty / minified), if valid.
  const apply = (next: Result<string>): void => {
    if (next.ok) setInput(next.value);
  };

  return (
    <>
      <p className="hint">{t('intro')}</p>
      <textarea
        className="name-input"
        style={{ width: '100%', minHeight: '110px', fontFamily: 'monospace', resize: 'vertical' }}
        placeholder='{"hello": "world"}'
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
        dir="ltr"
      />
      <div className="row">
        <button type="button" className="primary" onClick={() => apply(formatJson(input))}>
          {t('format')}
        </button>
        <button type="button" onClick={() => apply(minifyJson(input))}>
          {t('minify')}
        </button>
        <button type="button" onClick={() => setInput(SAMPLE)}>
          {t('sample')}
        </button>
        <button type="button" onClick={() => setInput('')}>
          {tc('clear')}
        </button>
        <CopyButton text={input} className="copy-btn-lg" />
      </div>

      {parsed !== null && !parsed.ok && <p className="error">{errorText(t, parsed.error)}</p>}

      {parsed !== null && parsed.ok && (
        <>
          <div className="row">
            <div className="chips">
              <button
                type="button"
                className={view === 'text' ? 'chip active' : 'chip'}
                onClick={() => setView('text')}
              >
                {t('view.formatted')}
              </button>
              <button
                type="button"
                className={view === 'tree' ? 'chip active' : 'chip'}
                onClick={() => setView('tree')}
              >
                {t('view.tree')}
              </button>
            </div>
          </div>
          {view === 'text' ? (
            <pre className="snippet-code json-formatted" dir="ltr">
              {formatted !== null && formatted.ok ? formatted.value : ''}
            </pre>
          ) : (
            <div className="json-tree">
              <TreeNode label={null} value={parsed.value} depth={0} />
            </div>
          )}
        </>
      )}
    </>
  );
}
