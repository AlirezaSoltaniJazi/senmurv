import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, ReactElement, SetStateAction } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { DEFAULT_GROUP_NAME, existingGroupNames } from '@/shared/accounts';
import { parseLocatorInput } from '@/shared/locators';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import type { Account, AccountLocatorSeed, LocatorKind, MatchResult, Result } from '@/shared/types';
import { useI18n, useT } from '@/sidepanel/i18n';
import { IconActionButton } from './IconActionButton';
import { LocatorKindToggle } from './LocatorKindToggle';
import { FrameworkChips, LocatorSuggestions } from './LocatorSuggestions';
import type { LocatorTabState } from '../locator-tab-state';

// Display order; each label is `target.<field>` in the `locator` catalog.
const ACCOUNT_TARGETS: AccountLocatorSeed['field'][] = [
  'username',
  'password',
  'loginButton',
  'otp',
  'confirmOtpButton',
];

interface Props {
  state: LocatorTabState;
  setState: Dispatch<SetStateAction<LocatorTabState>>;
  /** Merge a query+kind into the Accounts tab's in-progress draft, without
   *  navigating there — the user may want to keep picking/testing here. */
  onAddToAccount: (seed: AccountLocatorSeed) => void;
  /** Apply a query+kind directly to an EXISTING saved account (as opposed to
   *  the in-progress editor draft `onAddToAccount` seeds) — persisted right
   *  away, no editor involved. */
  onApplyToAccount: (id: string, seed: AccountLocatorSeed) => Promise<Result<void>>; // i18n-ignore (type, not text)
  /** Cap on drawn match badges when highlighting every match of a query. */
  matchHighlightMax: number;
  /** Seconds the "Added!" confirmation stays visible after adding to an account. */
  addedConfirmSeconds: number;
}

export function LocatorTab({
  state,
  setState,
  onAddToAccount,
  onApplyToAccount,
  matchHighlightMax,
  addedConfirmSeconds,
}: Props): ReactElement {
  const t = useT('locator');
  const tc = useT('common');
  const { dir } = useI18n();
  const {
    picking,
    result,
    error,
    filter,
    query,
    testCount,
    testKind,
    testedQuery,
    testError,
    highlighting,
    matchInfo,
  } = state;

  // Existing accounts, for the "Add to account" group + target-account
  // pickers — fetched once; this tab has no other reason to hold the list.
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [existingGroups, setExistingGroups] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  // '' means "seed a new (or the currently-open) draft"; otherwise the id of
  // an existing account to apply the locator to directly.
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [addedMessage, setAddedMessage] = useState<string | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = useCallback(
    (patch: Partial<LocatorTabState>) => setState((prev) => ({ ...prev, ...patch })),
    [setState]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<Account[]>>({ type: MESSAGE_TYPES.GET_ACCOUNTS });
      if (!cancelled && res.ok) {
        setAccounts(res.value);
        setExistingGroups(existingGroupNames(res.value));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Existing accounts in the currently-selected group scope (blank ==
  // Default, same fallback every other group operation uses) — offered in
  // the target-account picker alongside "(new account)".
  const itemsInGroup = accounts.filter(
    (a) => (a.group?.trim() || DEFAULT_GROUP_NAME) === (selectedGroup.trim() || DEFAULT_GROUP_NAME)
  );

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) clearTimeout(addedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.ELEMENT_PICKED) {
        update({ result: message.payload, picking: false });
      } else if (message.type === MESSAGE_TYPES.PICK_CANCELLED) {
        update({ picking: false });
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, [update]);

  // Tear the highlight mode down when the tab unmounts (a no-op if not active).
  useEffect(() => {
    return () => {
      void sendRuntimeMessage({
        type: MESSAGE_TYPES.STOP_TOOL_MODE,
        payload: { mode: 'match' },
      });
    };
  }, []);

  // Auto-detect CSS vs. XPath as the query changes (framework snippets, an
  // "xpath=" prefix, or a leading "//"), computed alongside the query update
  // rather than a separate effect (avoids a cascading render). The chip
  // still lets the user override this for the current query — e.g. when a
  // plain selector is ambiguous.
  function changeQuery(next: string): void {
    update({ query: next, testKind: parseLocatorInput(next).kind });
  }

  // Live re-highlight as the query changes while highlighting is on (debounced).
  useEffect(() => {
    if (!highlighting) return undefined;
    const id = setTimeout(() => {
      const parsed = parseLocatorInput(query);
      if (!parsed.query) return;
      update({ testedQuery: parsed.query });
      void (async () => {
        const res = await sendRuntimeMessage<Result<MatchResult>>({
          type: MESSAGE_TYPES.HIGHLIGHT_MATCHES,
          payload: { query: parsed.query, kind: testKind, maxHighlight: matchHighlightMax },
        });
        if (res.ok) {
          update({ matchInfo: res.value, testError: null });
        } else {
          update({ testError: res.error });
        }
      })();
    }, 300);
    return () => clearTimeout(id);
  }, [query, testKind, highlighting, update, matchHighlightMax]);

  async function startPick(): Promise<void> {
    // Starting a pick switches the in-page mode, which the arbiter tears the
    // highlight down for — reflect that in the panel so the nav strip clears.
    update({ error: null, highlighting: false, matchInfo: null });
    const res = await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.START_PICK });
    if (!res.ok) {
      update({ error: res.error });
      return;
    }
    update({ picking: true });
  }

  async function cancelPick(): Promise<void> {
    await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.CANCEL_PICK });
    update({ picking: false });
  }

  /** Fill the Test-a-locator box with `q`/`kind` and run it immediately —
   *  shared by the manual Test button and each suggestion's own Test button. */
  async function testValue(q: string, kind: LocatorKind): Promise<void> {
    update({ query: q, testKind: kind, testedQuery: q, testError: null, testCount: null });
    const res = await sendRuntimeMessage<Result<{ count: number }>>({
      type: MESSAGE_TYPES.TEST_LOCATOR,
      payload: { query: q, kind },
    });
    if (res.ok) update({ testCount: res.value.count });
    else update({ testError: res.error });
  }

  async function runTest(): Promise<void> {
    const parsed = parseLocatorInput(query);
    if (!parsed.query) return;
    await testValue(parsed.query, testKind);
  }

  async function toggleHighlight(): Promise<void> {
    if (highlighting) {
      update({ highlighting: false, matchInfo: null });
      await sendRuntimeMessage<Result<void>>({
        type: MESSAGE_TYPES.STOP_TOOL_MODE,
        payload: { mode: 'match' },
      });
      return;
    }
    update({ testError: null });
    const parsed = parseLocatorInput(query);
    if (!parsed.query) return;
    update({ testedQuery: parsed.query });
    const res = await sendRuntimeMessage<Result<MatchResult>>({
      type: MESSAGE_TYPES.HIGHLIGHT_MATCHES,
      payload: { query: parsed.query, kind: testKind, maxHighlight: matchHighlightMax },
    });
    if (res.ok) {
      update({ highlighting: true, matchInfo: res.value });
    } else {
      update({ testError: res.error });
    }
  }

  function showAdded(message: string): void {
    if (addedTimerRef.current !== null) clearTimeout(addedTimerRef.current);
    setAddedMessage(message);
    addedTimerRef.current = setTimeout(() => setAddedMessage(null), addedConfirmSeconds * 1000);
  }

  async function addToAccount(field: AccountLocatorSeed['field']): Promise<void> {
    const parsed = parseLocatorInput(query);
    if (!parsed.query) return;
    const label = t(`target.${field}`);

    if (selectedAccountId !== '') {
      const target = accounts.find((a) => a.id === selectedAccountId);
      const seed: AccountLocatorSeed = { query: parsed.query, kind: testKind, field };
      const res = await onApplyToAccount(selectedAccountId, seed);
      if (!res.ok) {
        update({ error: res.error });
        return;
      }
      showAdded(
        t('added.toAccount', {
          field: label,
          account: target?.name || target?.address || t('added.accountFallback'),
        })
      );
      return;
    }

    const seed: AccountLocatorSeed = { query: parsed.query, kind: testKind, field };
    const group = selectedGroup.trim();
    if (group !== '') seed.group = group;
    onAddToAccount(seed);
    showAdded(
      group !== ''
        ? t('added.toDraftGroup', { field: label, group })
        : t('added.toDraft', { field: label })
    );
  }

  /** Scroll to the previous/next match (delta ±1), wrapping around. */
  function stepMatch(delta: number): void {
    if (!matchInfo || matchInfo.shown === 0) return;
    const current = matchInfo.selected + 1; // 1-based; 0 when nothing is selected
    let next = current + delta;
    if (next < 1) next = matchInfo.shown;
    if (next > matchInfo.shown) next = 1;
    void (async () => {
      const res = await sendRuntimeMessage<Result<MatchResult>>({
        type: MESSAGE_TYPES.SCROLL_TO_MATCH,
        payload: { index: next },
      });
      if (res.ok) update({ matchInfo: res.value });
    })();
  }

  return (
    <div className="tab">
      <div className="row">
        {picking ? (
          <IconActionButton
            icon="✕"
            label={t('pick.cancel')}
            className="primary"
            onClick={() => void cancelPick()}
          />
        ) : (
          <IconActionButton
            icon="⌖"
            label={t('pick.start')}
            className="primary"
            onClick={() => void startPick()}
          />
        )}
      </div>
      {picking && <p className="hint">{t('pick.hint')}</p>}
      {error && <p className="error">{error}</p>}

      {/* Test a locator */}
      <div className="test-locator">
        <label className="field-label" htmlFor="loc-test">
          {t('test.label')}
        </label>
        <div className="row">
          <LocatorKindToggle value={testKind} onChange={(kind) => update({ testKind: kind })} />
          <input
            id="loc-test"
            className="name-input"
            dir="ltr"
            placeholder={t('test.placeholder')}
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runTest();
            }}
          />
          <button type="button" className="primary" onClick={() => void runTest()}>
            {t('test.button')}
          </button>
          <button
            type="button"
            className={highlighting ? 'primary' : ''}
            onClick={() => void toggleHighlight()}
          >
            {highlighting ? tc('clear') : t('highlight')}
          </button>
        </div>
        {query.trim() !== '' && (
          <div className="row">
            <span className="hint">{t('addTo.label')}</span>
            {ACCOUNT_TARGETS.map((field) => (
              <button key={field} type="button" onClick={() => void addToAccount(field)}>
                {t(`target.${field}`)}
              </button>
            ))}
            {existingGroups.length > 0 && (
              <select
                aria-label={t('addTo.groupAria')}
                value={selectedGroup}
                onChange={(e) => {
                  setSelectedGroup(e.target.value);
                  setSelectedAccountId('');
                }}
              >
                <option value="">{t('addTo.currentGroup')}</option>
                {existingGroups.map((g) => (
                  <option key={g} value={g} dir="auto">
                    {g}
                  </option>
                ))}
              </select>
            )}
            {itemsInGroup.length > 0 && (
              <select
                aria-label={t('addTo.accountAria')}
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
              >
                <option value="">{t('addTo.newAccount')}</option>
                {itemsInGroup.map((a) => (
                  <option key={a.id} value={a.id} dir="auto">
                    {a.name || a.address}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {addedMessage !== null && (
          <p className="status" dir="auto">
            {addedMessage}
          </p>
        )}
        {testCount !== null && (
          <p className={testCount === 1 ? 'status' : 'hint'}>
            {testCount === 0
              ? t('result.none')
              : testCount === 1
                ? t('result.unique')
                : t('result.notUnique', { count: testCount })}{' '}
            <span className="dim">
              {t.rich('result.tested', {
                kind: testKind,
                query: <code dir="ltr">{testedQuery}</code>,
              })}
            </span>
          </p>
        )}
        {highlighting && matchInfo && (
          <div className="row match-nav">
            {matchInfo.count === 0 ? (
              <span className="hint">{t('match.none')}</span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => stepMatch(-1)}
                  aria-label={t('match.previous')}
                >
                  {dir === 'rtl' ? '›' : '‹'}
                </button>
                <span className="hint">
                  {matchInfo.selected >= 0
                    ? t('match.position', {
                        current: matchInfo.selected + 1,
                        total: matchInfo.shown,
                      })
                    : t('match.highlighted', { count: matchInfo.shown })}
                </span>
                <button type="button" onClick={() => stepMatch(1)} aria-label={t('match.next')}>
                  {dir === 'rtl' ? '‹' : '›'}
                </button>
                {matchInfo.count > matchInfo.shown && (
                  <span className="dim">
                    {t('match.capped', { shown: matchInfo.shown, count: matchInfo.count })}
                  </span>
                )}
              </>
            )}
          </div>
        )}
        {testError && <p className="error">{testError}</p>}
      </div>

      {result && (
        <>
          <div className="element-info">
            <code dir="ltr">&lt;{result.element.tagName}&gt;</code>
            {result.element.textPreview && (
              <span className="text-preview">
                {t.rich('element.textPreview', {
                  text: <bdi>{result.element.textPreview}</bdi>,
                })}
              </span>
            )}
            {result.element.attributesPreview && (
              <div className="attrs" dir="ltr">
                {result.element.attributesPreview}
              </div>
            )}
          </div>

          <FrameworkChips filter={filter} onChange={(f) => update({ filter: f })} />
          <LocatorSuggestions
            suggestions={result.suggestions}
            filter={filter}
            onTest={(q, kind) => void testValue(q, kind)}
          />
        </>
      )}
    </div>
  );
}
