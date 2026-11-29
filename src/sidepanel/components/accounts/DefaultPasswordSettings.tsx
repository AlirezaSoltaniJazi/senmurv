import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import { useI18n, useT } from '@/sidepanel/i18n';
import type { DefaultPasswordState, Result } from '@/shared/types';

interface Props {
  /** Bumped whenever Accounts unlocks, so state refetches after a lock/unlock cycle. */
  reloadNonce: number;
  /** Told every time the "is a default password set" fact changes, so
   *  AccountEditor's "use default password" checkbox can disable itself. */
  onStateChange: (isSet: boolean) => void;
  /** How many saved accounts currently rely on the default password — Clear
   *  warns instead of silently locking them out of Login. */
  accountsUsingDefaultCount: number;
}

/** "Default password" accounts can opt into instead of saving their own. */
export function DefaultPasswordSettings({
  reloadNonce,
  onStateChange,
  accountsUsingDefaultCount,
}: Props): ReactElement {
  const t = useT('accounts');
  const tc = useT('common');
  const { intlLocale } = useI18n();
  const [state, setState] = useState<DefaultPasswordState | null>(null);
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const applyState = useCallback(
    (next: DefaultPasswordState) => {
      setState(next);
      onStateChange(next.isSet);
    },
    [onStateChange]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<DefaultPasswordState>>({
        type: MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE,
      });
      if (!cancelled && res.ok) applyState(res.value);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, applyState]);

  async function save(): Promise<void> {
    setError(null);
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.SAVE_DEFAULT_PASSWORD,
      payload: { password },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPassword('');
    setEditing(false);
    const next = await sendRuntimeMessage<Result<DefaultPasswordState>>({
      type: MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE,
    });
    if (next.ok) applyState(next.value);
  }

  async function clear(): Promise<void> {
    if (accountsUsingDefaultCount > 0) {
      const ok = window.confirm(
        t('defaultPassword.clearConfirm', { count: accountsUsingDefaultCount })
      );
      if (!ok) return;
    }
    await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.CLEAR_DEFAULT_PASSWORD });
    applyState({ isSet: false, updatedAt: null });
  }

  return (
    <div className="setting-row">
      <span className="setting-label">{t('defaultPassword.label')}</span>
      {!editing && state && (
        <div className="row">
          <span className="hint">
            {state.isSet
              ? t('defaults.setOn', {
                  date: new Date(state.updatedAt ?? 0).toLocaleString(intlLocale),
                })
              : t('defaults.notSet')}
          </span>
          <button type="button" onClick={() => setEditing(true)}>
            {state.isSet ? t('defaults.change') : t('defaults.set')}
          </button>
          {state.isSet && (
            <button type="button" className="danger" onClick={() => void clear()}>
              {tc('clear')}
            </button>
          )}
        </div>
      )}
      {editing && (
        <div className="row">
          <input
            className="name-input"
            type="password"
            dir="ltr"
            placeholder={t('defaultPassword.placeholder')}
            aria-label={t('defaultPassword.placeholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="button" className="primary" onClick={() => void save()}>
            {tc('save')}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setPassword('');
              setError(null);
            }}
          >
            {tc('cancel')}
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
