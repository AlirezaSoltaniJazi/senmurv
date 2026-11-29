import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import type { BypassState, LogicalNamesReport, Result } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';

/**
 * Dynamics Logical names: label every field, tab and section on the form with
 * its logical (schema) name — the identifier the Web API, Xrm scripts and
 * `[data-id]` selectors all key on, as opposed to the localized display name an
 * admin can rename.
 */
export function LogicalNamesTool(): ReactElement {
  const t = useT('tool-logicalnames');
  const tc = useT('common');
  const [hasXrm, setHasXrm] = useState<boolean | null>(null);
  const [report, setReport] = useState<LogicalNamesReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Capability probe, not a URL match: on-prem Dynamics runs on arbitrary
  // hostnames, so the only honest question is whether Xrm is actually there.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<BypassState>>({
        type: MESSAGE_TYPES.GET_BYPASS_STATE,
      });
      if (!cancelled) setHasXrm(res.ok ? res.value.hasXrm : false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const show = useCallback(async (): Promise<void> => {
    setBusy(true);
    setError(null);
    // Enter the mode first, so the arbiter owns pageMode and the labels are torn
    // down on tool switch / panel close (and by Clear below).
    await sendRuntimeMessage({
      type: MESSAGE_TYPES.START_TOOL_MODE,
      payload: { mode: 'logicalnames' },
    });
    const res = await sendRuntimeMessage<Result<LogicalNamesReport>>({
      type: MESSAGE_TYPES.SHOW_LOGICAL_NAMES,
    });
    setBusy(false);
    if (res.ok) setReport(res.value);
    else setError(res.error);
  }, []);

  const clear = useCallback(async (): Promise<void> => {
    await sendRuntimeMessage({
      type: MESSAGE_TYPES.STOP_TOOL_MODE,
      payload: { mode: 'logicalnames' },
    });
    setReport(null);
    setError(null);
  }, []);

  if (hasXrm === false) {
    return (
      <p className="hint">
        {t.rich('notDynamics', { xrm: <code dir="ltr">{'window.Xrm'}</code> })}
      </p>
    );
  }

  return (
    <>
      <p className="hint">
        {t.rich('intro', {
          logicalName: <strong>{t('logicalName')}</strong>,
          dataId: <code dir="ltr">{'data-id'}</code>,
        })}
      </p>
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={busy || hasXrm === null}
          onClick={() => void show()}
        >
          {busy ? t('reading') : t('show')}
        </button>
        <button type="button" disabled={report === null} onClick={() => void clear()}>
          {tc('clear')}
        </button>
      </div>

      {report && (
        <>
          <div className="data-list">
            <div className="data-row">
              <span className="data-key">{t('fields')}</span>
              <span className="data-value">{report.fields}</span>
            </div>
            <div className="data-row">
              <span className="data-key">{t('tabs')}</span>
              <span className="data-value">{report.tabs}</span>
            </div>
            <div className="data-row">
              <span className="data-key">{t('sections')}</span>
              <span className="data-value">{report.sections}</span>
            </div>
          </div>
          <p className="hint">
            {t(report.labelled < report.total ? 'labelledPartial' : 'labelled', {
              labelled: report.labelled,
              total: report.total,
            })}
          </p>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </>
  );
}
