import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import type { BypassState, Result, XrmWebApiRecord } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';

/**
 * God Mode's "Open record in Web API" button (Level Up for Dynamics CRM):
 * resolve the current Dynamics record to its Dataverse Web API URL and open it
 * in a new tab.
 */
export function WebApiTool(): ReactElement {
  const t = useT('tool-webapi');
  const [hasXrm, setHasXrm] = useState<boolean | null>(null);
  const [record, setRecord] = useState<XrmWebApiRecord | null>(null);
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

  async function resolve(): Promise<void> {
    setBusy(true);
    setError(null);
    const res = await sendRuntimeMessage<Result<XrmWebApiRecord>>({
      type: MESSAGE_TYPES.GET_XRM_WEB_API_URL,
    });
    setBusy(false);
    if (res.ok) setRecord(res.value);
    else setError(res.error);
  }

  function openNewTab(): void {
    if (!record) return;
    void browser.tabs.create({ url: record.url }).catch(() => setError(t('refusedUrl')));
  }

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
          webApiUrl: <strong>{t('webApiUrlStrong')}</strong>,
          example: <code dir="ltr">{'/api/data/v9.2/accounts(…)'}</code>,
          metadata: <code dir="ltr">{'Xrm.Utility.getEntityMetadata'}</code>,
        })}
      </p>
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={busy || hasXrm === null}
          onClick={() => void resolve()}
        >
          {busy ? t('resolving') : t('resolve')}
        </button>
      </div>

      {record && (
        <>
          <div className="data-list">
            <div className="data-row">
              <span className="data-key">{t('entity')}</span>
              <span className="data-value" dir="ltr">
                {record.entityLogicalName}
              </span>
            </div>
            <div className="data-row">
              <span className="data-key">{t('recordId')}</span>
              <span className="data-value" dir="ltr">
                {record.recordId}
              </span>
            </div>
          </div>
          <div className="snippet-row">
            <div className="snippet-head">
              <span className="snippet-fw">{t('webApiUrl')}</span>
              <CopyButton text={record.url} />
            </div>
            <code className="snippet-code" dir="ltr">
              {record.url}
            </code>
          </div>
          <div className="row">
            <button type="button" className="primary" onClick={openNewTab}>
              {t('openNewTab')}
            </button>
          </div>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </>
  );
}
