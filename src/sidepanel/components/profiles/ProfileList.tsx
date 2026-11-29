import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import {
  activeValue,
  findProfileFor,
  newProfile,
  PROFILE_TARGET_LABELS,
  profilesForAny,
  withCandidate,
  wrapValue,
} from '@/shared/profiles';
import type { ProfileTarget, Result, ValueProfile } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import { ProfileEditor } from './ProfileEditor';

interface Props {
  /** Which stores to list. Storage shows local + session together; Cookies just one. */
  targets: readonly ProfileTarget[];
  /** The store a brand-new profile defaults to (the tab's current area). */
  newTarget: ProfileTarget;
  /** Current live value for a profile's key, or null when unset. */
  currentValue: (profile: ValueProfile) => string | null;
  /** Write a (already wrapped) value; resolves to an error string or null. */
  onApply: (profile: ValueProfile, value: string) => Promise<string | null>; // i18n-ignore (TS generic, not text)
  /** Bumped by the tab whenever the underlying store changed, to re-render chips. */
  valuesNonce: number;
  /**
   * A profile handed over from a row's "+ Profile" button — opens the editor
   * pre-filled. When a profile already drives that key, its candidate list is
   * extended instead, so the same key never gets two profiles.
   */
  seed: ValueProfile | null;
  onSeedConsumed: () => void;
}

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

/**
 * The saved value-switchers, as their own view: each profile shows its live value
 * and its candidate values as chips; clicking a chip writes it. Ported from
 * phantom-mock's cookie/storage profiles.
 */
export function ProfileList({
  targets,
  newTarget,
  currentValue,
  onApply,
  valuesNonce,
  seed,
  onSeedConsumed,
}: Props): ReactElement {
  const t = useT('profiles');
  const tc = useT('common');
  const [profiles, setProfiles] = useState<ValueProfile[]>([]);
  const [editing, setEditing] = useState<ValueProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<ValueProfile[]>>({
        type: MESSAGE_TYPES.GET_PROFILES,
      });
      if (!cancelled && res.ok) setProfiles(res.value);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // One-shot seed from a row's "+ Profile" button: open the editor pre-filled,
  // extending the profile that already drives this key rather than duplicating it.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!seed) return;
    const existing = findProfileFor(profiles, seed.target, seed.key);
    setEditing(existing ? withCandidate(existing, seed.values[0] ?? '') : seed);
    setError(null);
    onSeedConsumed();
  }, [seed, profiles, onSeedConsumed]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const mine = profilesForAny(profiles, targets);
  // Only worth labelling each row's store when more than one is listed.
  const showTarget = targets.length > 1;

  async function save(profile: ValueProfile): Promise<void> {
    const res = await sendRuntimeMessage<Result<ValueProfile[]>>({
      type: MESSAGE_TYPES.SAVE_PROFILE,
      payload: { profile: { ...profile, updatedAt: nowMs() } },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setProfiles(res.value);
    setEditing(null);
  }

  async function remove(profile: ValueProfile): Promise<void> {
    if (!window.confirm(t('confirmDelete', { name: profile.name }))) return;
    const res = await sendRuntimeMessage<Result<ValueProfile[]>>({
      type: MESSAGE_TYPES.DELETE_PROFILE,
      payload: { id: profile.id },
    });
    if (res.ok) setProfiles(res.value);
    else setError(res.error);
  }

  async function apply(profile: ValueProfile, raw: string): Promise<void> {
    setError(null);
    const failure = await onApply(profile, wrapValue(profile, raw));
    if (failure !== null) setError(failure);
  }

  return (
    <div className="profiles-panel">
      <div className="row">
        {editing === null && (
          <button
            type="button"
            className="primary"
            onClick={() => setEditing(newProfile(newTarget, nowMs()))}
          >
            {t('newProfile')}
          </button>
        )}
      </div>

      {editing !== null ? (
        <ProfileEditor
          key={editing.id}
          initial={editing}
          onSave={(p) => void save(p)}
          onCancel={() => setEditing(null)}
        />
      ) : mine.length === 0 ? (
        <p className="hint">{t.rich('emptyHint', { button: <strong>{t('fromRow')}</strong> })}</p>
      ) : (
        <ul className="profile-list">
          {mine.map((p) => {
            const current = currentValue(p);
            const live = activeValue(p, current);
            return (
              <li key={p.id} className={p.enabled ? 'profile-row' : 'profile-row disabled'}>
                <div className="profile-head">
                  <span className="profile-name" dir="auto">
                    {p.name}
                  </span>
                  {showTarget && (
                    <span className="badge dim">
                      {p.target === 'cookie' ? t('target.cookie') : PROFILE_TARGET_LABELS[p.target]}
                    </span>
                  )}
                  <code className="profile-key">{p.key}</code>
                  <span className="profile-actions">
                    <button
                      type="button"
                      title={p.enabled ? t('disable') : t('enable')}
                      aria-label={p.enabled ? t('disable') : t('enable')}
                      aria-pressed={p.enabled}
                      className={p.enabled ? 'toggle-step on' : 'toggle-step'}
                      onClick={() => void save({ ...p, enabled: !p.enabled })}
                    >
                      ⏻
                    </button>
                    <button type="button" onClick={() => setEditing(p)}>
                      {tc('edit')}
                    </button>
                    <button type="button" className="danger" onClick={() => void remove(p)}>
                      {tc('delete')}
                    </button>
                  </span>
                </div>
                <div className="profile-current">
                  <span className="field-label">{t('now')}</span>
                  <code>{current === null ? t('notSet') : current || t('emptyValue')}</code>
                </div>
                <div className="chips" data-nonce={valuesNonce}>
                  {p.values.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={live === v ? 'chip active' : 'chip'}
                      disabled={!p.enabled}
                      dir="auto"
                      title={t('setValueTitle', { key: p.key, value: wrapValue(p, v) })}
                      onClick={() => void apply(p, v)}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
