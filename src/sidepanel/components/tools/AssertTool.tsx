import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import { buildStateAssertions } from '@/shared/tools/state-assertions';
import type { ElementState, LocatorSet, ToolPickData } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { FrameworkChips, LocatorSuggestions } from '@/sidepanel/components/LocatorSuggestions';
import type { FrameworkFilter } from '@/sidepanel/components/LocatorSuggestions';
import { useT } from '@/sidepanel/i18n';

/** Technical token placed into the translated intro. */
const DISABLED_CODE = <code>disabled</code>; // i18n-ignore

/** The assert arm of the pick union — the only one this tool handles. */
type AssertPick = Extract<ToolPickData, { tool: 'assert' }>;

/** Best CSS-usable selector for assertions (mirrors MeasureTool). */
function pickSelector(locators: LocatorSet): string {
  const css = locators.suggestions.find((s) => s.strategy === 'css');
  const rec = locators.suggestions.find((s) => s.recommended);
  return css?.value ?? rec?.value ?? '#selector';
}

function Row({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="data-row">
      <span className="data-key">{label}</span>
      <span className="data-value">{value}</span>
    </div>
  );
}

function StateView({ state }: { state: ElementState }): ReactElement {
  const t = useT('tool-assert');
  const yesNo = (b: boolean): string => (b ? t('yes') : t('no'));
  return (
    <div className="data-list">
      <Row label={t('row.element')} value={`<${state.tag}>`} />
      <Row label={t('row.visible')} value={yesNo(state.visible)} />
      {state.text !== null && <Row label={t('row.text')} value={state.text} />}
      {state.value !== null && <Row label={t('row.value')} value={state.value} />}
      {state.checked !== null && <Row label={t('row.checked')} value={yesNo(state.checked)} />}
      <Row label={t('row.enabled')} value={state.disabled ? t('disabledNo') : t('yes')} />
      {state.readOnly && <Row label={t('row.readonly')} value={t('yes')} />}
      {state.attributes.map((a) => (
        <Row
          key={a.name}
          label={`@${a.name}`} // i18n-ignore — an attribute name
          value={a.value}
        />
      ))}
    </div>
  );
}

export function AssertTool(): ReactElement {
  const t = useT('tool-assert');
  const [picked, setPicked] = useState<AssertPick | null>(null);
  const [filter, setFilter] = useState<FrameworkFilter>('playwright');

  useEffect(() => {
    void sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'assert' },
    });
  }, []);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.TOOL_PICKED && message.payload.tool === 'assert') {
        setPicked(message.payload);
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  const assertions =
    picked?.locators !== undefined
      ? buildStateAssertions(picked.data, pickSelector(picked.locators))
      : [];
  const shown = filter === 'all' ? assertions : assertions.filter((a) => a.framework === filter);

  return (
    <>
      <p className="hint">{t.rich('intro', { disabled: DISABLED_CODE })}</p>

      {picked === null ? (
        <p className="hint dim">{t('nothingPicked')}</p>
      ) : (
        <>
          <StateView state={picked.data} />

          <h3 className="section-title">{t('assertions')}</h3>
          <FrameworkChips filter={filter} onChange={setFilter} />
          <ul className="snippet-list">
            {shown.map((a) => (
              <li key={`${a.framework}-${a.label}`} className="snippet-row">
                <div className="snippet-head">
                  <span className="snippet-fw">{a.label}</span>
                  <CopyButton text={a.code} />
                </div>
                <code className="snippet-code" dir="ltr">
                  {a.code}
                </code>
              </li>
            ))}
          </ul>

          {picked.locators !== undefined && (
            <>
              <h3 className="section-title">{t('locators')}</h3>
              <LocatorSuggestions suggestions={picked.locators.suggestions} filter={filter} />
            </>
          )}
        </>
      )}
    </>
  );
}
