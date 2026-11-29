import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import { TAB_ORDER_PAGE_KEYS } from '@/shared/page-text';
import {
  renderTabOrderReport,
  reportMimeType,
  tabOrderFilename,
} from '@/shared/tools/findings-report';
import type { ReportFormat } from '@/shared/tools/findings-report';
import type { LocatorSet, Result, TabIssue, TabOrderScan, TabStop } from '@/shared/types';
import { FrameworkChips, LocatorSuggestions } from '@/sidepanel/components/LocatorSuggestions';
import type { FrameworkFilter } from '@/sidepanel/components/LocatorSuggestions';
import { useT } from '@/sidepanel/i18n';
import { usePageText } from '@/sidepanel/page-text';

/** Catalog key for each finding's chip label. */
const ISSUE_KEY: Record<TabIssue, string> = {
  'positive-tabindex': 'issue.positiveTabindex',
  'no-accessible-name': 'issue.noName',
  offscreen: 'issue.offscreen',
  'order-mismatch': 'issue.orderMismatch',
};

const FORMATS: ReportFormat[] = ['txt', 'csv', 'json'];

function StopRow({
  stop,
  expanded,
  locators,
  onToggle,
}: {
  stop: TabStop;
  expanded: boolean;
  locators: LocatorSet | null;
  onToggle: () => void;
}): ReactElement {
  const t = useT('tool-taborder');
  const [filter, setFilter] = useState<FrameworkFilter>('all');
  return (
    <li className="locator-card">
      <button type="button" className="tool-row" onClick={onToggle}>
        <span className="swatch-row">
          <span className="badge">{stop.index}</span>
          <code dir="ltr">
            &lt;{stop.tag}&gt;
            {stop.tabindex > 0 ? ` tabindex=${stop.tabindex}` : ''}
          </code>
          {stop.name !== '' ? (
            <span className="dim" dir="auto">
              {t('quotedName', { name: stop.name })}
            </span>
          ) : null}
          {stop.inShadow && <span className="dim">{t('shadow')}</span>}
        </span>
        {stop.issues.length > 0 && (
          <span className="chips">
            {stop.issues.map((i) => (
              <span className="count many" key={i}>
                {t.dyn(ISSUE_KEY[i])}
              </span>
            ))}
          </span>
        )}
      </button>
      {expanded && locators !== null && (
        <>
          <FrameworkChips filter={filter} onChange={setFilter} />
          <LocatorSuggestions suggestions={locators.suggestions} filter={filter} />
        </>
      )}
    </li>
  );
}

interface Props {
  /** Cap on tab-order stops the scan retains before giving up. */
  maxStops: number;
}

export function TabOrderTool({ maxStops }: Props): ReactElement {
  const t = useT('tool-taborder');
  const [scan, setScan] = useState<TabOrderScan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [locators, setLocators] = useState<Record<number, LocatorSet>>({});
  const pageText = usePageText(TAB_ORDER_PAGE_KEYS);

  const rescan = useCallback(async (): Promise<void> => {
    setBusy(true);
    setError(null);
    // Enter the taborder mode first, so the arbiter owns pageMode and the badges
    // are torn down on tool switch / unmount (and by the Clear button below).
    await sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'taborder' },
    });
    const res = await sendRuntimeMessage<Result<TabOrderScan>>({
      type: MESSAGE_TYPES.SCAN_TAB_ORDER,
      payload: { maxStops, text: pageText },
    });
    setBusy(false);
    if (res.ok) {
      setScan(res.value);
      setStale(false);
      setExpanded(null);
      setLocators({});
    } else {
      setError(res.error);
    }
  }, [maxStops, pageText]);

  const clear = useCallback(async (): Promise<void> => {
    await sendRuntimeMessage({
      type: MESSAGE_TYPES.STOP_TOOL_MODE,
      payload: { mode: 'taborder' },
    });
    setScan(null);
    setStale(false);
    setExpanded(null);
    setLocators({});
  }, []);

  useEffect(() => {
    void (async () => {
      await rescan();
    })();
  }, [rescan]);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.TOOL_STREAM && message.payload.tool === 'taborder') {
        setStale(true);
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  async function toggle(index: number): Promise<void> {
    if (expanded === index) {
      setExpanded(null);
      return;
    }
    setExpanded(index);
    if (locators[index] === undefined) {
      const res = await sendRuntimeMessage<Result<LocatorSet>>({
        type: MESSAGE_TYPES.GET_STOP_LOCATORS,
        payload: { source: 'taborder', index },
      });
      if (res.ok) setLocators((prev) => ({ ...prev, [index]: res.value }));
    }
  }

  function download(format: ReportFormat): void {
    if (scan === null) return;
    const blob = new Blob([renderTabOrderReport(scan, format)], {
      type: reportMimeType(format),
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tabOrderFilename(format);
    a.click();
    URL.revokeObjectURL(url);
  }

  const issueCount = scan?.stops.filter((s) => s.issues.length > 0).length ?? 0;

  return (
    <>
      <div className="row">
        <button type="button" className="primary" disabled={busy} onClick={() => void rescan()}>
          {scan === null ? t('scan') : t('rescan')}
        </button>
        {scan !== null && (
          <button type="button" disabled={busy} onClick={() => void clear()}>
            {t('clearOverlay')}
          </button>
        )}
        {scan !== null && (
          <span className="dim">
            {t('summary', { count: scan.stops.length, issues: issueCount })}
          </span>
        )}
      </div>

      {error !== null && <p className="error">{error}</p>}
      {stale && (
        <p className="status">
          {t('stale')}{' '}
          <button type="button" className="copy-btn" onClick={() => void rescan()}>
            {t('rescan')}
          </button>
        </p>
      )}

      {scan !== null && (
        <>
          <ul className="locator-list">
            {scan.stops.map((stop) => (
              <StopRow
                key={stop.index}
                stop={stop}
                expanded={expanded === stop.index}
                locators={locators[stop.index] ?? null}
                onToggle={() => void toggle(stop.index)}
              />
            ))}
          </ul>

          <h3 className="section-title">{t('export')}</h3>
          <div className="row">
            {FORMATS.map((f) => (
              <button key={f} type="button" onClick={() => download(f)}>
                {f.toUpperCase()}
              </button>
            ))}
          </div>

          {scan.warnings.map((w) => (
            <p className="hint" key={w}>
              {w}
            </p>
          ))}
        </>
      )}
    </>
  );
}
