import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import { buildBoundaryChecklist, describePattern } from '@/shared/tools/validation-contract';
import type { BoundaryCase, FieldConstraint, FieldContract, ToolPickData } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { FrameworkChips, LocatorSuggestions } from '@/sidepanel/components/LocatorSuggestions';
import type { FrameworkFilter } from '@/sidepanel/components/LocatorSuggestions';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';

type T = TFunction<'tool-validation'>;

/** Constraints whose value is the module's literal 'yes' (a boolean attribute is present). */
const FLAG_CONSTRAINTS = new Set(['required', 'multiple', 'readonly']);

/** The validation arm of the pick union — the only one this tool handles. */
type ValidationPick = Extract<ToolPickData, { tool: 'validation' }>;

const EXPECT_CLASS: Record<BoundaryCase['expect'], string> = {
  reject: 'badge fail',
  accept: 'badge pass',
  review: 'badge conflict',
};

/** A boundary case's label in the UI language, keyed on its stable `code`. */
function caseLabel(c: BoundaryCase, t: T): string {
  return t.dyn(`case.${c.code}`, c.vars);
}

function checklistText(contract: FieldContract, cases: BoundaryCase[], t: T): string {
  const lines = [t('checklistTitle', { field: contract.label }), ''];
  for (const c of cases) {
    const ex = c.example ? `  →  ${JSON.stringify(c.example)}` : '';
    lines.push(`[${t.dyn(`expect.${c.expect}`)}] ${caseLabel(c, t)}${ex}`);
  }
  return lines.join('\n');
}

/** A constraint's value cell: booleans read as Yes, a pattern gets its translated gloss. */
function ConstraintValue({ c, t }: { c: FieldConstraint; t: T }): ReactElement {
  const tc = useT('common');
  if (FLAG_CONSTRAINTS.has(c.name) && c.value === 'yes') return <>{tc('yes')}</>;
  if (c.name === 'pattern') {
    const gloss = describePattern(c.value);
    return (
      <>
        <span dir="ltr">{c.value}</span>
        <span className="dim"> — {t.dyn(`pattern.${gloss.code}`, gloss.vars)}</span>
      </>
    );
  }
  return (
    <>
      <span dir="ltr">{c.value}</span>
      {c.detail !== undefined && <span className="dim"> — {c.detail}</span>}
    </>
  );
}

function ContractView({ contract }: { contract: FieldContract }): ReactElement {
  const t = useT('tool-validation');
  return (
    <div className="data-list">
      <div className="data-row">
        <span className="data-key">{t('row.field')}</span>
        <span className="data-value" dir="ltr">
          {contract.label}
        </span>
      </div>
      {contract.validity && (
        <div className="data-row">
          <span className="data-key">{t('row.validityNow')}</span>
          <span className="data-value">
            {contract.validity.valid
              ? t('valid')
              : t('invalid', {
                  // ValidityState flag names (valueMissing, tooLong…) are API names, kept verbatim.
                  flags: contract.validity.failing.join(', ') || t('unknownFlag'),
                })}
          </span>
        </div>
      )}
      {contract.constraints.map((c) => (
        <div className="data-row" key={c.name}>
          <span className="data-key" dir="ltr">
            {c.name}
          </span>
          <span className="data-value">
            <ConstraintValue c={c} t={t} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ValidationTool(): ReactElement {
  const t = useT('tool-validation');
  const [picked, setPicked] = useState<ValidationPick | null>(null);
  const [filter, setFilter] = useState<FrameworkFilter>('all');

  useEffect(() => {
    void sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'validation' },
    });
  }, []);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.TOOL_PICKED && message.payload.tool === 'validation') {
        setPicked(message.payload);
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  const contract = picked?.data ?? null;
  const cases = useMemo(() => (contract ? buildBoundaryChecklist(contract) : []), [contract]);

  return (
    <>
      <p className="hint">{t('intro')}</p>
      {contract === null ? (
        <p className="hint dim">{t('empty')}</p>
      ) : (
        <>
          {!contract.isFormField && <p className="hint">{t('notFormField')}</p>}
          <ContractView contract={contract} />

          {cases.length > 0 && (
            <>
              <div className="row">
                <h3 className="section-title" style={{ margin: 0 }}>
                  {t('checklist')}
                </h3>
                <CopyButton text={checklistText(contract, cases, t)} label={t('copyChecklist')} />
              </div>
              <ul className="stack-list">
                {cases.map((c, i) => (
                  <li key={i} className="stack-layer">
                    <div className="stack-head">
                      <span className={EXPECT_CLASS[c.expect]}>{t.dyn(`expect.${c.expect}`)}</span>
                      <span>{caseLabel(c, t)}</span>
                      {c.example ? <CopyButton text={c.example} label={t('copyValue')} /> : null}
                    </div>
                    {c.example ? (
                      <code className="stack-meta" dir="auto">
                        {c.example}
                      </code>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          )}

          {picked?.locators && (
            <>
              <h3 className="section-title">{t('locators')}</h3>
              <FrameworkChips filter={filter} onChange={setFilter} />
              <LocatorSuggestions suggestions={picked.locators.suggestions} filter={filter} />
            </>
          )}
        </>
      )}
    </>
  );
}
