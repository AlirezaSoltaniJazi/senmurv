import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import { useI18n, useT } from '@/sidepanel/i18n';
import type { DefaultOtpState, Result } from '@/shared/types';

interface Props {
  /** Bumped whenever Accounts unlocks, so state refetches after a lock/unlock cycle. */
  reloadNonce: number;
  /** Told every time the "is a default OTP code set" fact changes, so
   *  AccountEditor's "use default OTP code" checkbox can disable itself. */
  onStateChange: (isSet: boolean) => void;
  /** How many saved accounts currently rely on the default OTP code — Clear
   *  warns instead of silently breaking their OTP step. */
  accountsUsingDefaultCount: number;
}

/** "Default OTP code" accounts can opt into instead of saving their own —
 *  for staging/QA environments where a fixed test code is accepted. */
export function DefaultOtpSettings({
  reloadNonce,
  onStateChange,
  accountsUsingDefaultCount,
}: Props): ReactElement {
  const t = useT('accounts');
  const tc = useT('common');
  const { intlLocale } = useI18n();
  const [state, setState] = useState<DefaultOtpState | null>(null);
  const [editing, setEditing] = useState(false);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);

  const applyState = useCallback(
    (next: DefaultOtpState) => {
      setState(next);
      onStateChange(next.isSet);
    },
    [onStateChange]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<DefaultOtpState>>({
        type: MESSAGE_TYPES.GET_DEFAULT_OTP_STATE,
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
      type: MESSAGE_TYPES.SAVE_DEFAULT_OTP,
      payload: { otp },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOtp('');
    setEditing(false);
    const next = await sendRuntimeMessage<Result<DefaultOtpState>>({
      type: MESSAGE_TYPES.GET_DEFAULT_OTP_STATE,
    });
    if (next.ok) applyState(next.value);
  }

  async function clear(): Promise<void> {
    if (accountsUsingDefaultCount > 0) {
      const ok = window.confirm(t('defaultOtp.clearConfirm', { count: accountsUsingDefaultCount }));
      if (!ok) return;
    }
    await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.CLEAR_DEFAULT_OTP });
    applyState({ isSet: false, updatedAt: null });
  }

  return (
    <div className="setting-row">
      <span className="setting-label">{t('defaultOtp.label')}</span>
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
            placeholder={t('defaultOtp.placeholder')}
            aria-label={t('defaultOtp.placeholder')}
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
          />
          <button type="button" className="primary" onClick={() => void save()}>
            {tc('save')}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setOtp('');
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
