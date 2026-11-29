import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import type { FontInfo, FontSource, ToolPickData } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { FrameworkChips, LocatorSuggestions } from '@/sidepanel/components/LocatorSuggestions';
import type { FrameworkFilter } from '@/sidepanel/components/LocatorSuggestions';
import { useT } from '@/sidepanel/i18n';

type FontPick = Extract<ToolPickData, { tool: 'font' }>;

/** The CSS shorthand property's name — code, never translated. */
const FONT_PROPERTY = 'font';

/** Catalog key for each typeface source badge. */
const SOURCE_KEY: Record<FontSource, `source.${FontSource}`> = {
  web: 'source.web',
  local: 'source.local',
  generic: 'source.generic',
  unknown: 'source.unknown',
};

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

function Report({ info }: { info: FontInfo }): ReactElement {
  const t = useT('tool-font');
  const lh =
    info.lineHeight.px !== null
      ? `${info.lineHeight.px}px${info.lineHeight.ratio !== null ? ` (${info.lineHeight.ratio}×)` : ''}`
      : info.lineHeight.raw;
  return (
    <>
      <div className="swatch-row">
        <span className="badge">{t(SOURCE_KEY[info.rendered.source])}</span>
        <span className="contrast-ratio" style={{ fontSize: '18px' }}>
          {info.rendered.family}
        </span>
        <CopyButton text={info.rendered.family} label={t('copyName')} />
      </div>
      {info.rendered.src !== null && (
        <p className="hint" dir="ltr">
          {t('fontFaceSrc', { src: info.rendered.src })}
        </p>
      )}

      <div className="data-list">
        <Row label={t('row.stack')} value={info.stack.join(', ')} copy />
        <Row
          label={t('row.size')}
          value={`${info.size.px}px · ${info.size.pt}pt · ${info.size.rem}rem`}
        />
        <Row label={t('row.weight')} value={`${info.weight.value} — ${info.weight.name}`} />
        <Row label={t('row.style')} value={info.style} />
        <Row label={t('row.lineHeight')} value={lh} />
        {info.letterSpacing !== 'normal' && (
          <Row label={t('row.letterSpacing')} value={info.letterSpacing} />
        )}
        {info.wordSpacing !== 'normal' && (
          <Row label={t('row.wordSpacing')} value={info.wordSpacing} />
        )}
        {info.textTransform !== 'none' && (
          <Row label={t('row.textTransform')} value={info.textTransform} />
        )}
        {info.fontVariant !== 'normal' && (
          <Row label={t('row.fontVariant')} value={info.fontVariant} />
        )}
        <Row label={t('row.colour')} value={info.color} copy />
      </div>

      <h3 className="section-title">{t('cssShorthand')}</h3>
      <div className="snippet-row">
        <div className="snippet-head">
          <span className="snippet-fw">{FONT_PROPERTY}</span>
          <CopyButton text={info.shorthand} />
        </div>
        <code className="snippet-code" dir="ltr">
          font: {info.shorthand};
        </code>
      </div>
    </>
  );
}

export function FontTool(): ReactElement {
  const t = useT('tool-font');
  const [live, setLive] = useState<FontInfo | null>(null);
  const [picked, setPicked] = useState<FontPick | null>(null);
  const [filter, setFilter] = useState<FrameworkFilter>('all');

  useEffect(() => {
    void sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'font' },
    });
  }, []);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.TOOL_STREAM && message.payload.tool === 'font') {
        setLive(message.payload.data);
      } else if (message.type === MESSAGE_TYPES.TOOL_PICKED && message.payload.tool === 'font') {
        setPicked(message.payload);
        setLive(message.payload.data);
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  const info = picked?.data ?? live;

  return (
    <>
      <p className="hint">{t('intro')}</p>
      {info === null ? <p className="hint dim">{t('nothingInspected')}</p> : <Report info={info} />}

      {picked?.locators && (
        <>
          <h3 className="section-title">{t('locators')}</h3>
          <FrameworkChips filter={filter} onChange={setFilter} />
          <LocatorSuggestions suggestions={picked.locators.suggestions} filter={filter} />
        </>
      )}
    </>
  );
}
