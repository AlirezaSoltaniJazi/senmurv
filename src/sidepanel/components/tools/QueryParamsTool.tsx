import { Fragment, useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import {
  addParam,
  buildUrl,
  findIdParam,
  findParam,
  newQueryParamSet,
  parseUrl,
  removeParam,
  setParam,
  updateParam,
} from '@/shared/tools/query-params';
import type { QueryParam, QueryParamSet } from '@/shared/tools/query-params';
import type { Result } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

/** Read the active tab's URL. The panel holds `tabs`, so no worker round-trip. */
function readActiveUrl(onUrl: (url: string) => void): void {
  void browser.tabs
    .query({ active: true, lastFocusedWindow: true })
    .then((tabs) => onUrl(tabs[0]?.url ?? ''))
    .catch(() => undefined);
}

/** Navigate the active tab (a true redirect), rather than opening a new one. */
function navigateActiveTab(url: string, onError: () => void): void {
  void browser.tabs
    .query({ active: true, lastFocusedWindow: true })
    .then((tabs) => {
      const id = tabs[0]?.id;
      if (typeof id !== 'number') return undefined;
      return browser.tabs.update(id, { url });
    })
    .catch(() => onError());
}

export function QueryParamsTool(): ReactElement {
  const t = useT('tool-queryparams');
  const tc = useT('common');
  const [currentUrl, setCurrentUrl] = useState('');
  const [customName, setCustomName] = useState('');
  // Builder state.
  const [base, setBase] = useState('');
  const [rows, setRows] = useState<QueryParam[]>([]);
  const [hash, setHash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // Saved whole-builder snapshots (base + every row + hash), one click to recall.
  const [sets, setSets] = useState<QueryParamSet[]>([]);
  // null = the "+ Save this set" button; a string = the naming input is open.
  const [savingName, setSavingName] = useState<string | null>(null);
  // Inline rename of a saved set.
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const refresh = useCallback((): void => {
    readActiveUrl(setCurrentUrl);
  }, []);

  // Initial read of the active tab's URL.
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Initial read of saved sets.
  useEffect(() => {
    void (async () => {
      const res = await sendRuntimeMessage<Result<QueryParamSet[]>>({
        type: MESSAGE_TYPES.GET_QUERY_PARAM_SETS,
      });
      if (res.ok) setSets(res.value);
    })();
  }, []);

  const parsedCurrent = currentUrl === '' ? null : parseUrl(currentUrl);
  const currentParams = parsedCurrent?.ok ? parsedCurrent.value.params : [];
  const idParam = findIdParam(currentParams);
  const customValue = customName.trim() === '' ? null : findParam(currentParams, customName);

  /** Split the live URL into the builder's base + rows — the primary flow. */
  function loadCurrent(): void {
    setError(null);
    const parsed = parseUrl(currentUrl);
    if (!parsed.ok) {
      // parseUrl fails only on an empty or unparsable URL.
      setError(
        currentUrl.trim() === ''
          ? t('error.noUrl')
          : t('error.invalidUrl', { url: currentUrl.trim() })
      );
      return;
    }
    setBase(parsed.value.base);
    setRows(parsed.value.params);
    setHash(parsed.value.hash);
    setStatus(t('status.loadedCurrent'));
  }

  function clearBuilder(): void {
    setBase('');
    setRows([]);
    setHash('');
    setError(null);
    setStatus(null);
  }

  /** Fill the `id` row from the live URL's id (the "sync" button). */
  function syncId(): void {
    if (!idParam) {
      setError(t('error.noId'));
      return;
    }
    setError(null);
    setRows((prev) => setParam(prev, 'id', idParam.value));
    setStatus(t('status.synced', { name: 'id', value: idParam.value }));
  }

  /** Fill the custom-named row from the live URL's value for that name. */
  function syncCustom(): void {
    const name = customName.trim();
    if (name === '' || customValue === null) {
      setError(t('error.paramMissing'));
      return;
    }
    setError(null);
    setRows((prev) => setParam(prev, name, customValue));
    setStatus(t('status.synced', { name, value: customValue }));
  }

  const built = base.trim() === '' ? '' : buildUrl(base.trim(), rows, hash);

  function openNewTab(): void {
    if (built === '') return;
    void browser.tabs.create({ url: built }).catch(() => setError(t('error.refused')));
  }

  function goHere(): void {
    if (built === '') return;
    navigateActiveTab(built, () => setError(t('error.refused')));
  }

  /** Save the whole builder — base, every row, and the hash — as one named set. */
  async function saveSet(): Promise<void> {
    const name = (savingName ?? '').trim();
    if (name === '') {
      setError(t('error.nameSet'));
      return;
    }
    setError(null);
    const set = newQueryParamSet(name, base, rows, hash, nowMs());
    const res = await sendRuntimeMessage<Result<QueryParamSet[]>>({
      type: MESSAGE_TYPES.SAVE_QUERY_PARAM_SET,
      payload: { set },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSets(res.value);
    setSavingName(null);
    setStatus(t('status.saved', { name }));
  }

  /** Load a saved set back into the builder in one step. */
  function applySet(set: QueryParamSet): void {
    setError(null);
    setBase(set.base);
    setRows(set.params);
    setHash(set.hash);
    setStatus(t('status.loaded', { name: set.name }));
  }

  async function removeSet(set: QueryParamSet): Promise<void> {
    if (!window.confirm(t('confirmDelete', { name: set.name }))) return;
    const res = await sendRuntimeMessage<Result<QueryParamSet[]>>({
      type: MESSAGE_TYPES.DELETE_QUERY_PARAM_SET,
      payload: { id: set.id },
    });
    if (res.ok) setSets(res.value);
    else setError(res.error);
  }

  function startRename(set: QueryParamSet): void {
    setRenamingId(set.id);
    setRenameValue(set.name);
  }

  async function saveRename(id: string): Promise<void> {
    const name = renameValue.trim();
    setRenamingId(null);
    const set = sets.find((s) => s.id === id);
    if (!set || name === '' || name === set.name) return;
    const res = await sendRuntimeMessage<Result<QueryParamSet[]>>({
      type: MESSAGE_TYPES.SAVE_QUERY_PARAM_SET,
      payload: { set: { ...set, name, updatedAt: nowMs() } },
    });
    if (res.ok) setSets(res.value);
    else setError(res.error);
  }

  return (
    <>
      {/* ── 1. Current URL + Fetch ID ─────────────────────────────── */}
      <h3 className="section-title">{t('currentUrl')}</h3>
      <div className="row">
        <code className="kv-value" dir="ltr" title={currentUrl}>
          {currentUrl || t('noUrl')}
        </code>
        <CopyButton text={currentUrl} />
        <button type="button" onClick={refresh} title={t('rereadTab')} aria-label={t('rereadTab')}>
          ↻
        </button>
      </div>

      <div className="data-list">
        <div className="data-row">
          <span className="data-key" dir="ltr">
            {'id'}
          </span>
          <span
            className="data-value"
            dir={idParam ? 'ltr' : undefined}
            title={idParam?.value ?? ''}
          >
            {idParam ? idParam.value : t('noId')}
          </span>
          {idParam && <CopyButton text={idParam.value} />}
        </div>
      </div>

      {/* ── 2. Custom query param ─────────────────────────────────── */}
      <h3 className="section-title">{t('customParam')}</h3>
      <div className="row">
        <input
          className="name-input"
          dir="ltr"
          placeholder={t('customParamPlaceholder')}
          aria-label={t('customParamAria')}
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
        />
        <code className="kv-value" dir="auto" title={customValue ?? ''}>
          {customName.trim() === ''
            ? '—'
            : (customValue ?? t('paramNotInUrl', { name: customName.trim() }))}
        </code>
        {customValue !== null && <CopyButton text={customValue} />}
      </div>

      {/* ── 3. Build & open ───────────────────────────────────────── */}
      <h3 className="section-title">{t('buildOpen')}</h3>
      <div className="row">
        <button type="button" className="primary" onClick={loadCurrent}>
          {t('loadCurrent')}
        </button>
        <button type="button" onClick={syncId} title={t('syncIdTitle')}>
          {t('syncId')}
        </button>
        <button type="button" onClick={syncCustom} title={t('syncCustomTitle')}>
          {t('syncCustom')}
        </button>
        <button type="button" onClick={clearBuilder}>
          {tc('clear')}
        </button>
      </div>

      <input
        className="name-input"
        dir="ltr"
        placeholder={t('basePlaceholder', { example: 'https://org.crm4.dynamics.com/main.aspx' })}
        aria-label={t('baseAria')}
        value={base}
        onChange={(e) => setBase(e.target.value)}
      />

      <ul className="kv-list">
        {rows.map((row, i) => (
          // Rows are positional and names repeat legally, so the index IS the identity.
          <li key={i} className="kv-row">
            <div className="kv-head">
              <input
                className="name-input qp-name"
                dir="ltr"
                placeholder={t('rowName')}
                aria-label={t('rowNameAria', { n: i + 1 })}
                value={row.name}
                onChange={(e) => setRows((prev) => updateParam(prev, i, { name: e.target.value }))}
              />
              <input
                className="name-input qp-value"
                dir="ltr"
                placeholder={t('rowValue')}
                aria-label={t('rowValueAria', { n: i + 1 })}
                value={row.value}
                onChange={(e) => setRows((prev) => updateParam(prev, i, { value: e.target.value }))}
              />
              <span className="kv-actions">
                <button
                  type="button"
                  className="danger"
                  title={t('removeRow')}
                  aria-label={t('removeRowAria', { n: i + 1 })}
                  onClick={() => setRows((prev) => removeParam(prev, i))}
                >
                  ✕
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="row">
        <button type="button" onClick={() => setRows((prev) => addParam(prev))}>
          {t('addParam')}
        </button>
      </div>

      {built !== '' && (
        <div className="snippet-row">
          <div className="snippet-head">
            <span className="snippet-fw">{t('result')}</span>
            <CopyButton text={built} />
          </div>
          <code className="snippet-code" dir="ltr">
            {built}
          </code>
        </div>
      )}

      <div className="row">
        <button type="button" className="primary" disabled={built === ''} onClick={openNewTab}>
          {t('openNewTab')}
        </button>
        <button type="button" disabled={built === ''} onClick={goHere}>
          {t('goHere')}
        </button>
      </div>

      {/* ── 4. Saved sets ─────────────────────────────────────────── */}
      <h3 className="section-title">{t('savedSets')}</h3>
      <div className="row">
        {savingName === null ? (
          <button type="button" onClick={() => setSavingName('')} title={t('saveSetTitle')}>
            {t('saveSet')}
          </button>
        ) : (
          <>
            <input
              className="name-input"
              dir="auto"
              placeholder={t('setNamePlaceholder')}
              aria-label={t('setNameAria')}
              autoFocus
              value={savingName}
              onChange={(e) => setSavingName(e.target.value)}
            />
            <button type="button" className="primary" onClick={() => void saveSet()}>
              {tc('save')}
            </button>
            <button type="button" onClick={() => setSavingName(null)}>
              {tc('cancel')}
            </button>
          </>
        )}
      </div>

      {sets.length > 0 && (
        <div className="chips">
          {sets.map((set) => (
            <Fragment key={set.id}>
              {renamingId === set.id ? (
                <input
                  className="name-input"
                  dir="auto"
                  aria-label={t('renameAria', { name: set.name })}
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={() => void saveRename(set.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveRename(set.id);
                    else if (e.key === 'Escape') setRenamingId(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="chip"
                  dir="auto"
                  title={t(set.hash ? 'loadSetTitleHash' : 'loadSetTitle', {
                    count: set.params.length,
                  })}
                  onClick={() => applySet(set)}
                >
                  {set.name}
                </button>
              )}
              <button
                type="button"
                className="chip"
                title={t('renameTitle', { name: set.name })}
                aria-label={t('renameAria', { name: set.name })}
                onClick={() => startRename(set)}
              >
                ✎
              </button>
              <button
                type="button"
                className="chip danger"
                title={t('deleteTitle', { name: set.name })}
                aria-label={t('deleteAria', { name: set.name })}
                onClick={() => void removeSet(set)}
              >
                ✕
              </button>
            </Fragment>
          ))}
        </div>
      )}

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </>
  );
}
