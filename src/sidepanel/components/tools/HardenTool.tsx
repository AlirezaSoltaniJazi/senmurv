import { useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { parseLocatorInput } from '@/shared/locators';
import { sendRuntimeMessage } from '@/shared/messages';
import { scoreSelector } from '@/shared/tools/selector-score';
import type { BrittlenessFlag, SelectorScore } from '@/shared/tools/selector-score';
import type { LocatorKind, LocatorSet, LocatorSuggestion, Result } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { FrameworkChips, LocatorSuggestions } from '@/sidepanel/components/LocatorSuggestions';
import type { FrameworkFilter } from '@/sidepanel/components/LocatorSuggestions';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';

/** Technical token placed into the translated intro. */
const NTH_CHILD_CODE = <code>nth-child</code>; // i18n-ignore

const PLACEHOLDER = '#app > div:nth-child(2) > ul > li:nth-child(3)';

interface Hardened {
  readonly query: string;
  readonly kind: LocatorKind;
  readonly score: SelectorScore;
  readonly set: LocatorSet;
  readonly count: number;
}

/** A brittleness flag's text by its stable id; the module's English for an unknown id. */
function flagText(
  t: TFunction<'tool-harden'>,
  flag: BrittlenessFlag,
  part: 'label' | 'detail'
): string {
  const key = `flag.${flag.id}.${part}`;
  const text = t.dyn(key);
  return text === key ? flag[part] : text;
}

function ScoreBadge({ score }: { score: SelectorScore }): ReactElement {
  const t = useT('tool-harden');
  return (
    <span className={`quality q-${score.quality}`}>
      {t('score', { score: score.score, quality: t(`quality.${score.quality}`) })}
    </span>
  );
}

function Result_({ result }: { result: Hardened }): ReactElement {
  const t = useT('tool-harden');
  const [filter, setFilter] = useState<FrameworkFilter>('all');
  const recommended: LocatorSuggestion | undefined =
    result.set.suggestions.find((s) => s.recommended) ?? result.set.suggestions[0];

  return (
    <>
      <h3 className="section-title">{t('yourSelector')}</h3>
      <div className="snippet-row">
        <div className="snippet-head">
          <ScoreBadge score={result.score} />
          {result.count > 1 && <span className="dim">{t('matches', { count: result.count })}</span>}
        </div>
        <code className="snippet-code" dir="ltr">
          {result.query}
        </code>
      </div>
      {result.score.flags.length > 0 && (
        <div className="chips">
          {result.score.flags.map((f) => (
            <span key={f.id} className="chip danger" title={flagText(t, f, 'detail')}>
              {flagText(t, f, 'label')}
            </span>
          ))}
        </div>
      )}

      {recommended && (
        <>
          <h3 className="section-title">{t('hardened')}</h3>
          <div className="snippet-row">
            <div className="snippet-head">
              <span className="snippet-fw">{recommended.label}</span>
              <span className={`quality q-${recommended.quality}`}>
                {t(`quality.${recommended.quality}`)}
              </span>
              <CopyButton text={recommended.value} />
            </div>
            <code className="snippet-code" dir="ltr">
              {recommended.value}
            </code>
          </div>
        </>
      )}

      <h3 className="section-title">{t('allLocators')}</h3>
      <FrameworkChips filter={filter} onChange={setFilter} />
      <LocatorSuggestions suggestions={result.set.suggestions} filter={filter} />
    </>
  );
}

export function HardenTool(): ReactElement {
  const t = useT('tool-harden');
  const [input, setInput] = useState('');
  const [result, setResult] = useState<Hardened | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function harden(): Promise<void> {
    setError(null);
    setResult(null);
    const parsed = parseLocatorInput(input);
    if (!parsed.query) return;
    const score = scoreSelector(parsed.query, parsed.kind);
    const res = await sendRuntimeMessage<Result<{ set: LocatorSet; count: number }>>({
      type: MESSAGE_TYPES.RESOLVE_SELECTOR,
      payload: { query: parsed.query, kind: parsed.kind },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setResult({
      query: parsed.query,
      kind: parsed.kind,
      score,
      set: res.value.set,
      count: res.value.count,
    });
  }

  return (
    <>
      <p className="hint">{t.rich('intro', { nthChild: NTH_CHILD_CODE })}</p>
      <textarea
        className="name-input"
        style={{ width: '100%', minHeight: '60px', fontFamily: 'monospace', resize: 'vertical' }}
        placeholder={PLACEHOLDER}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
        dir="ltr"
      />
      <div className="row">
        <button type="button" className="primary" onClick={() => void harden()}>
          {t('harden')}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {result && <Result_ result={result} />}
    </>
  );
}
