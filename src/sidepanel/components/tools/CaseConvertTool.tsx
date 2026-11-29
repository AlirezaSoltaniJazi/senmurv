import { useState } from 'react';
import type { ReactElement } from 'react';
import { CASE_OPTIONS, convertCase } from '@/shared/tools/case-convert';
import type { CaseKind } from '@/shared/tools/case-convert';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';

const SAMPLE = 'The Quick Brown Fox Jumps Over the Lazy Dog';

/**
 * Case styles whose label is natural language (`case.<key>` in the catalog).
 * The programming cases — camelCase, snake_case, kebab-case… — are technical
 * names and keep the module's label verbatim.
 */
const TRANSLATED_CASES: ReadonlySet<CaseKind> = new Set<CaseKind>([
  'upper',
  'lower',
  'capitalized',
  'title',
  'sentence',
  'alternating',
  'inverse',
]);

export function CaseConvertTool(): ReactElement {
  const t = useT('tool-case');
  const tc = useT('common');
  const [input, setInput] = useState('');

  return (
    <>
      <p className="hint">{t('intro')}</p>
      <textarea
        className="name-input"
        style={{ width: '100%', minHeight: '90px', resize: 'vertical' }}
        placeholder={t('placeholder')}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
      />
      <div className="chips">
        {CASE_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className="chip"
            onClick={() => setInput((current) => convertCase(current, opt.key))}
          >
            {TRANSLATED_CASES.has(opt.key) ? t.dyn(`case.${opt.key}`) : opt.label}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" onClick={() => setInput(SAMPLE)}>
          {t('sample')}
        </button>
        <button type="button" onClick={() => setInput('')}>
          {tc('clear')}
        </button>
        <CopyButton text={input} className="copy-btn-lg" />
      </div>
    </>
  );
}
