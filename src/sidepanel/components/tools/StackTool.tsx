import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import { STACK_PAGE_KEYS } from '@/shared/page-text';
import type {
  LocatorStrategy,
  LocatorSuggestion,
  StackLayer,
  StackReport,
  ToolPickData,
} from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';
import { usePageText } from '@/sidepanel/page-text';

/** The stack arm of the pick union — the only one this tool handles. */
type StackPick = Extract<ToolPickData, { tool: 'stack' }>;

function relBadge(layer: StackLayer, t: TFunction<'tool-stack'>): { cls: string; text: string } {
  if (layer.relation === 'hit') return { cls: 'badge hit', text: t('rel.hit') };
  if (layer.relation === 'above') return { cls: 'badge dim', text: t('rel.clickThrough') };
  return layer.interactive
    ? { cls: 'badge fail', text: t('rel.blocked') }
    : { cls: 'badge dim', text: t('rel.below') };
}

/**
 * Locator strategies whose `shared/locators.ts` label is natural language (the
 * same set LocatorSuggestions translates); the rest are attribute / ARIA names
 * and stay verbatim.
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

function strategyLabel(s: LocatorSuggestion, t: TFunction<'tool-stack'>): string {
  return TRANSLATED_STRATEGIES.has(s.strategy) ? t.dyn(`strategy.${s.strategy}`) : s.label;
}

function Layer({ layer }: { layer: StackLayer }): ReactElement {
  const t = useT('tool-stack');
  const badge = relBadge(layer, t);
  return (
    <li className={`stack-layer${layer.relation === 'hit' ? ' hit' : ''}`}>
      <div className="stack-head">
        <span className={badge.cls}>{badge.text}</span>
        <code className="stack-tag">{layer.tag}</code>
        {layer.interactive && <span className="dim">{t('clickable')}</span>}
      </div>
      <div className="stack-meta dim" dir="ltr">
        z-index: {layer.zIndex} · {layer.position} · opacity {layer.opacity} · pointer-events:{' '}
        {layer.pointerEvents} · {layer.width}×{layer.height}
      </div>
      {layer.locator && (
        <div className="snippet-row">
          <div className="snippet-head">
            <span className="snippet-fw">{strategyLabel(layer.locator, t)}</span>
            <span className={`quality q-${layer.locator.quality}`}>
              {t.dyn(`quality.${layer.locator.quality}`)}
            </span>
            <CopyButton text={layer.locator.value} />
          </div>
          <code className="snippet-code" dir="ltr">
            {layer.locator.value}
          </code>
        </div>
      )}
    </li>
  );
}

function Report({ report }: { report: StackReport }): ReactElement {
  const t = useT('tool-stack');
  return (
    <>
      {report.interceptsInteractive && (
        <div className="stack-warn">
          {t.rich('intercepted', {
            blocking: <strong>{t('blocking')}</strong>,
            hit: <span className="badge hit">{t('rel.hit')}</span>,
          })}
        </div>
      )}
      <p className="hint dim">
        {t('layerCount', { count: report.layers.length, x: report.point.x, y: report.point.y })}
      </p>
      <ul className="stack-list">
        {report.layers.map((layer, i) => (
          <Layer key={i} layer={layer} />
        ))}
      </ul>
    </>
  );
}

export function StackTool(): ReactElement {
  const t = useT('tool-stack');
  const [picked, setPicked] = useState<StackPick | null>(null);
  const pageText = usePageText(STACK_PAGE_KEYS);

  useEffect(() => {
    void sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'stack', text: pageText },
    });
  }, [pageText]);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.TOOL_PICKED && message.payload.tool === 'stack') {
        setPicked(message.payload);
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  return (
    <>
      <p className="hint">{t('intro')}</p>
      {picked === null ? <p className="hint dim">{t('empty')}</p> : <Report report={picked.data} />}
    </>
  );
}
