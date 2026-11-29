import { useEffect, useRef, useState } from 'react';
import type { Dispatch, ReactElement, SetStateAction } from 'react';
import {
  ACCOUNTS_PIN_MAX_LENGTH,
  ACCOUNTS_PIN_MIN_LENGTH,
  MESSAGE_TYPES,
} from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import { existingGroupNames, isValidPin, newAccount } from '@/shared/accounts';
import type { Account, AccountDraft, AccountsLockState, Result } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import { AccountEditor } from './accounts/AccountEditor';
import { AccountList } from './accounts/AccountList';
import { AccountsSecurity } from './accounts/AccountsSecurity';
import { DefaultOtpSettings } from './accounts/DefaultOtpSettings';
import { DefaultPasswordSettings } from './accounts/DefaultPasswordSettings';

/** The in-progress account draft, if any — lifted to App.tsx so it (and the
 *  Locator tab's "Add to account" seeding into it) survives switching away
 *  and back, the same reason recorderSteps/tool live there. */
export interface AccountEditingState {
  account: Account;
  isNew: boolean;
}

interface Props {
  reloadNonce: number;
  editing: AccountEditingState | null;
  setEditing: Dispatch<SetStateAction<AccountEditingState | null>>;
  /** Bumped whenever the Locator tab seeds a field into `editing`, so
   *  AccountEditor (which only reads its `initial` prop once, on mount)
   *  remounts and picks up the change even when it was already open. */
  seedGeneration: number;
  /** Seconds a saved account must be hovered before its description tooltip appears. */
  tooltipDelaySeconds: number;
  /** Seconds a login-error banner stays visible before auto-dismissing. */
  loginErrorDisplaySeconds: number;
  /** Seconds an "Apply to group(s)" result banner stays visible. */
  applyResultDisplaySeconds: number;
}

const DEFAULT_SESSION_MINUTES = 30;
/** The worker's code for "accounts are locked" — compared by code, since `error` is translated. */
const LOCKED_ERROR_CODE = 'errors:crypto.locked';

export function AccountsTab({
  reloadNonce,
  editing,
  setEditing,
  seedGeneration,
  tooltipDelaySeconds,
  loginErrorDisplaySeconds,
  applyResultDisplaySeconds,
}: Props): ReactElement {
  const t = useT('accounts');
  const pinRange = { min: ACCOUNTS_PIN_MIN_LENGTH, max: ACCOUNTS_PIN_MAX_LENGTH };
  const [lockState, setLockState] = useState<AccountsLockState | null>(null);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  // Manual display order of real (non-Default) groups — Default always
  // sorts first regardless, and a group not yet in here falls back to
  // alphabetical (see shared/accounts.ts's reorderGroups).
  const [groupOrder, setGroupOrder] = useState<string[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [loginErrors, setLoginErrors] = useState<Record<string, string>>({});
  // Pending "clear this account's login error" timers, keyed by account id —
  // so a login error auto-dismisses after loginErrorDisplaySeconds.
  const loginErrorTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [unlockNonce, setUnlockNonce] = useState(0);
  // Told by DefaultPasswordSettings whenever it changes; lets the editor's
  // "use default password" checkbox disable itself until one is set.
  const [isDefaultPasswordSet, setIsDefaultPasswordSet] = useState(false);
  // Same, for DefaultOtpSettings / "use default OTP code".
  const [isDefaultOtpSet, setIsDefaultOtpSet] = useState(false);

  async function refreshLockState(): Promise<AccountsLockState | null> {
    const res = await sendRuntimeMessage<Result<AccountsLockState>>({
      type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE,
    });
    if (!res.ok) return null;
    setLockState(res.value);
    return res.value;
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const state = await refreshLockState();
      if (cancelled || !state?.isUnlocked) return;
      const res = await sendRuntimeMessage<Result<Account[]>>({ type: MESSAGE_TYPES.GET_ACCOUNTS });
      if (!cancelled && res.ok) setAccounts(res.value);
      const orderRes = await sendRuntimeMessage<Result<string[]>>({
        type: MESSAGE_TYPES.GET_ACCOUNTS_GROUP_ORDER,
      });
      if (!cancelled && orderRes.ok) setGroupOrder(orderRes.value);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, unlockNonce]);

  useEffect(() => {
    const timers = loginErrorTimers.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  async function setUpPin(): Promise<void> {
    setAuthError(null);
    if (!isValidPin(pin)) {
      setAuthError(t('pin.invalid', pinRange));
      return;
    }
    if (pin !== confirmPin) {
      setAuthError(t('pin.mismatch'));
      return;
    }
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin, sessionMinutes: DEFAULT_SESSION_MINUTES },
    });
    if (!res.ok) {
      setAuthError(res.error);
      return;
    }
    setPin('');
    setConfirmPin('');
    setUnlockNonce((n) => n + 1);
  }

  async function unlock(): Promise<void> {
    setAuthError(null);
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.UNLOCK_ACCOUNTS,
      payload: { pin },
    });
    if (!res.ok) {
      setAuthError(res.error);
      return;
    }
    setPin('');
    setUnlockNonce((n) => n + 1);
  }

  async function saveAccount(draft: AccountDraft): Promise<void> {
    const res = await sendRuntimeMessage<Result<Account[]>>({
      type: MESSAGE_TYPES.SAVE_ACCOUNT,
      payload: { account: draft },
    });
    if (res.ok) {
      setAccounts(res.value);
      setEditing(null);
    }
  }

  async function duplicateAccount(account: Account): Promise<void> {
    const res = await sendRuntimeMessage<Result<Account[]>>({
      type: MESSAGE_TYPES.DUPLICATE_ACCOUNT,
      payload: { id: account.id },
    });
    if (res.ok) setAccounts(res.value);
  }

  async function renameGroup(from: string, to: string): Promise<void> {
    const res = await sendRuntimeMessage<Result<Account[]>>({
      type: MESSAGE_TYPES.RENAME_GROUP,
      payload: { from, to },
    });
    if (res.ok) setAccounts(res.value);
  }

  async function moveToGroup(id: string, group: string): Promise<void> {
    const res = await sendRuntimeMessage<Result<Account[]>>({
      type: MESSAGE_TYPES.MOVE_ACCOUNT_TO_GROUP,
      payload: { id, group },
    });
    if (res.ok) setAccounts(res.value);
  }

  async function moveBefore(movingId: string, targetId: string): Promise<void> {
    const res = await sendRuntimeMessage<Result<Account[]>>({
      type: MESSAGE_TYPES.MOVE_ACCOUNT_BEFORE,
      payload: { movingId, targetId },
    });
    if (res.ok) setAccounts(res.value);
  }

  async function moveGroupBefore(movingName: string, targetName: string): Promise<void> {
    const res = await sendRuntimeMessage<Result<string[]>>({
      type: MESSAGE_TYPES.MOVE_ACCOUNTS_GROUP_BEFORE,
      payload: { movingName, targetName },
    });
    if (res.ok) setGroupOrder(res.value);
  }

  async function deleteAccount(account: Account): Promise<void> {
    if (!window.confirm(t('confirmDelete', { name: account.name || account.address }))) {
      return;
    }
    const res = await sendRuntimeMessage<Result<Account[]>>({
      type: MESSAGE_TYPES.DELETE_ACCOUNT,
      payload: { id: account.id },
    });
    if (res.ok) setAccounts(res.value);
  }

  function clearLoginError(id: string): void {
    const timer = loginErrorTimers.current[id];
    if (timer !== undefined) {
      clearTimeout(timer);
      delete loginErrorTimers.current[id];
    }
    setLoginErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  async function login(account: Account): Promise<void> {
    setPendingId(account.id);
    clearLoginError(account.id);
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.RUN_ACCOUNT_LOGIN,
      payload: { id: account.id },
    });
    setPendingId(null);
    if (!res.ok) {
      setLoginErrors((prev) => ({ ...prev, [account.id]: res.error }));
      if (res.code === LOCKED_ERROR_CODE) void refreshLockState();
      loginErrorTimers.current[account.id] = setTimeout(
        () => clearLoginError(account.id),
        loginErrorDisplaySeconds * 1000
      );
    }
  }

  if (!lockState) return <div className="tab" />;

  if (!lockState.isPinSet) {
    return (
      <div className="tab">
        <h3 className="section-title">{t('setup.title')}</h3>
        <p className="hint">{t('setup.hint')}</p>
        <input
          className="name-input"
          type="password"
          inputMode="numeric"
          maxLength={ACCOUNTS_PIN_MAX_LENGTH}
          dir="ltr"
          placeholder={t('setup.pinPlaceholder', pinRange)}
          aria-label={t('setup.pinPlaceholder', pinRange)}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
        <input
          className="name-input"
          type="password"
          inputMode="numeric"
          maxLength={ACCOUNTS_PIN_MAX_LENGTH}
          dir="ltr"
          placeholder={t('setup.confirmPin')}
          aria-label={t('setup.confirmPin')}
          value={confirmPin}
          onChange={(e) => setConfirmPin(e.target.value)}
        />
        <div className="row">
          <button type="button" className="primary" onClick={() => void setUpPin()}>
            {t('setup.setPin')}
          </button>
        </div>
        {authError && <p className="error">{authError}</p>}
      </div>
    );
  }

  if (!lockState.isUnlocked) {
    return (
      <div className="tab">
        <h3 className="section-title">{t('unlock.title')}</h3>
        <input
          className="name-input"
          type="password"
          inputMode="numeric"
          maxLength={ACCOUNTS_PIN_MAX_LENGTH}
          dir="ltr"
          placeholder={t('unlock.pin')}
          aria-label={t('unlock.pin')}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void unlock();
          }}
        />
        <div className="row">
          <button type="button" className="primary" onClick={() => void unlock()}>
            {t('unlock.unlock')}
          </button>
        </div>
        {authError && <p className="error">{authError}</p>}
      </div>
    );
  }

  return (
    <div className="tab">
      <div className="row">
        <button
          type="button"
          className="primary"
          onClick={() => setEditing({ account: newAccount(Date.now()), isNew: true })}
        >
          {t('newAccount')}
        </button>
      </div>

      {editing ? (
        <AccountEditor
          key={`${editing.account.id}:${seedGeneration}`}
          initial={editing.account}
          isNew={editing.isNew}
          isDefaultPasswordSet={isDefaultPasswordSet}
          isDefaultOtpSet={isDefaultOtpSet}
          existingGroups={existingGroupNames(accounts)}
          onGroupAccountsChanged={setAccounts}
          applyResultDisplaySeconds={applyResultDisplaySeconds}
          onSave={(draft) => void saveAccount(draft)}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <AccountList
          accounts={accounts}
          groupOrder={groupOrder}
          pendingId={pendingId}
          loginErrors={loginErrors}
          tooltipDelaySeconds={tooltipDelaySeconds}
          onLogin={(account) => void login(account)}
          onEdit={(account) => setEditing({ account, isNew: false })}
          onDuplicate={(account) => void duplicateAccount(account)}
          onDelete={(account) => void deleteAccount(account)}
          onRenameGroup={(from, to) => void renameGroup(from, to)}
          onMoveToGroup={(id, group) => void moveToGroup(id, group)}
          onMoveBefore={(movingId, targetId) => void moveBefore(movingId, targetId)}
          onMoveGroupBefore={(movingName, targetName) =>
            void moveGroupBefore(movingName, targetName)
          }
        />
      )}

      <DefaultPasswordSettings
        reloadNonce={unlockNonce}
        onStateChange={setIsDefaultPasswordSet}
        accountsUsingDefaultCount={accounts.filter((a) => a.useDefaultPassword).length}
      />
      <DefaultOtpSettings
        reloadNonce={unlockNonce}
        onStateChange={setIsDefaultOtpSet}
        accountsUsingDefaultCount={accounts.filter((a) => a.useDefaultOtp).length}
      />
      <AccountsSecurity
        sessionMinutes={lockState.sessionMinutes}
        onSessionMinutesChange={(minutes) =>
          setLockState((prev) => (prev ? { ...prev, sessionMinutes: minutes } : prev))
        }
        onLocked={() => void refreshLockState()}
      />
    </div>
  );
}
