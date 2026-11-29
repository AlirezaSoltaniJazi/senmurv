import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { FRAMEWORK_LABELS, MESSAGE_TYPES } from '@/shared/constants';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import { MEASURE_PAGE_KEYS } from '@/shared/page-text';
import { buildSizeAssertions } from '@/shared/tools/assertions';
import { round } from '@/shared/tools/measure';
import type {
  BoxModel,
  BoxSides,
  LocatorSet,
  MeasureData,
  MeasureMode,
  SizeAssertion,
  ToolPickData,
} from '@/shared/types';

/** The measure arm of the pick union — the only one this tool handles. */
type MeasurePick = Extract<ToolPickData, { tool: 'measure' }>;
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { FrameworkChips, LocatorSuggestions } from '@/sidepanel/components/LocatorSuggestions';
import type { FrameworkFilter } from '@/sidepanel/components/LocatorSuggestions';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';
import { usePageText } from '@/sidepanel/page-text';

// Display order; each label is `mode.<key>` and each hint `hint.<key>` in the catalog.
const MODES: MeasureMode[] = ['element', 'region', 'distance'];

/**
 * `shared/tools/assertions.ts` labels each snippet "<Framework> — content box" /
 * "— bounding box" in English (pinned by its tests); rebuild that label in the
 * UI language from the framework and which box the label names.
 */
function assertionLabel(a: SizeAssertion, t: TFunction<'tool-measure'>): string {
  const framework = FRAMEWORK_LABELS[a.framework] ?? a.framework;
  if (a.label.endsWith('content box')) return t('assertion.contentBox', { framework });
  if (a.label.endsWith('bounding box')) return t('assertion.boundingBox', { framework });
  return a.label;
}

function Row({
  label,
  value,
  copy,
}: {
  label: string;
  value: string;
  copy?: boolean;
}): ReactElement {
  return (
    <div className="data-row">
      <span className="data-key">{label}</span>
      <span className="data-value" dir="ltr">
        {value}
      </span>
      {copy === true && <CopyButton text={value} />}
    </div>
  );
}

const sides = (s: BoxSides): string =>
  `${round(s.top)} · ${round(s.right)} · ${round(s.bottom)} · ${round(s.left)}`;

function BoxModelView({ box, tag }: { box: BoxModel; tag: string }): ReactElement {
  const t = useT('tool-measure');
  return (
    <div className="data-list">
      <Row label={t('row.element')} value={`<${tag}>`} />
      <Row label={t('row.content')} value={`${box.content.width} × ${box.content.height}`} copy />
      <Row
        label={t('row.borderBox')}
        value={`${box.borderBox.width} × ${box.borderBox.height}`}
        copy
      />
      <Row label={t('row.marginBox')} value={`${box.marginBox.width} × ${box.marginBox.height}`} />
      <Row label={t('row.padding')} value={sides(box.padding)} />
      <Row label={t('row.border')} value={sides(box.border)} />
      <Row label={t('row.margin')} value={sides(box.margin)} />
      {box.transform !== null && <Row label={t('row.transform')} value={box.transform} />}
    </div>
  );
}

function ReadingView({ data }: { data: MeasureData }): ReactElement {
  const t = useT('tool-measure');
  if (data.mode === 'region') {
    const r = data.region;
    return (
      <div className="data-list">
        <Row label={t('row.size')} value={`${r.width} × ${r.height}`} copy />
        <Row label={t('row.viewportXy')} value={`${r.viewport.left}, ${r.viewport.top}`} />
        <Row label={t('row.pageXy')} value={`${r.page.left}, ${r.page.top}`} />
      </div>
    );
  }
  if (data.mode === 'distance') {
    const d = data.distance;
    return (
      <div className="data-list">
        <Row label={t('row.horizontalGap')} value={`${d.horizontal}`} copy />
        <Row label={t('row.verticalGap')} value={`${d.vertical}`} copy />
        <Row label={t('row.centerToCenter')} value={`${d.centerToCenter}`} />
        <Row label={t('row.centerDelta')} value={`${d.dx}, ${d.dy}`} />
      </div>
    );
  }
  return <BoxModelView box={data.box} tag={data.tag} />;
}

/** Best CSS-usable selector for size assertions. */
function pickSelector(locators: LocatorSet): string {
  const css = locators.suggestions.find((s) => s.strategy === 'css');
  const rec = locators.suggestions.find((s) => s.recommended);
  return css?.value ?? rec?.value ?? '#selector';
}

export function MeasureTool(): ReactElement {
  const t = useT('tool-measure');
  const [mode, setMode] = useState<MeasureMode>('element');
  const [live, setLive] = useState<MeasureData | null>(null);
  const [picked, setPicked] = useState<MeasurePick | null>(null);
  const [filter, setFilter] = useState<FrameworkFilter>('all');

  // (Re)start the in-page mode on mount and whenever the sub-mode changes.
  // ToolShell sends STOP_TOOL_MODE on unmount, so there is nothing to tear down
  // here. startMeasure() is idempotent, so re-sending START just re-configures.
  // The reading reset lives in selectMode (an event handler), not here, so the
  // effect stays free of synchronous setState.
  const pageText = usePageText(MEASURE_PAGE_KEYS);
  useEffect(() => {
    void sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'measure', measureMode: mode, text: pageText },
    });
  }, [mode, pageText]);

  function selectMode(next: MeasureMode): void {
    setLive(null);
    setPicked(null);
    setMode(next);
  }

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.TOOL_STREAM && message.payload.tool === 'measure') {
        setLive(message.payload.data);
      } else if (message.type === MESSAGE_TYPES.TOOL_PICKED && message.payload.tool === 'measure') {
        setPicked(message.payload);
        setLive(message.payload.data);
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  const reading = picked?.data ?? live;
  const pickedElement = picked?.data.mode === 'element' && picked.locators ? picked.locators : null;
  const assertions =
    picked?.data.mode === 'element' && picked.locators
      ? buildSizeAssertions(picked.data.box, pickSelector(picked.locators))
      : [];
  const shownAssertions =
    filter === 'all' ? assertions : assertions.filter((a) => a.framework === filter);

  return (
    <>
      <div className="chips">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            className={mode === m ? 'chip active' : 'chip'}
            onClick={() => selectMode(m)}
          >
            {t.dyn(`mode.${m}`)}
          </button>
        ))}
      </div>
      <p className="hint">{t.dyn(`hint.${mode}`)}</p>

      {reading === null ? <p className="hint dim">{t('empty')}</p> : <ReadingView data={reading} />}

      {pickedElement !== null && (
        <>
          <h3 className="section-title">{t('locators')}</h3>
          <FrameworkChips filter={filter} onChange={setFilter} />
          <LocatorSuggestions suggestions={pickedElement.suggestions} filter={filter} />

          <h3 className="section-title">{t('sizeAssertions')}</h3>
          <ul className="snippet-list">
            {shownAssertions.map((a) => (
              <li key={`${a.framework}-${a.label}`} className="snippet-row">
                <div className="snippet-head">
                  <span className="snippet-fw">{assertionLabel(a, t)}</span>
                  <CopyButton text={a.code} />
                </div>
                <code className="snippet-code" dir="ltr">
                  {a.code}
                </code>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
