import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import { profileFromEntry } from '@/shared/profiles';
import { formatJson } from '@/shared/tools/json-format';
import type {
  Result,
  StorageArea,
  StorageItem,
  ValueProfile,
  WebStorageSnapshot,
} from '@/shared/types';
import { useErrorText, useT } from '@/sidepanel/i18n';
import { reloadActiveTab } from '@/sidepanel/tab-reload';
import { CopyButton } from './CopyButton';
import { IconActionButton } from './IconActionButton';
import { ProfileList } from './profiles/ProfileList';

interface Props {
  /** Reload the page after any successful storage change (persisted preference). */
  autoReload: boolean;
  onAutoReloadChange: (next: boolean) => void;
}

const AREAS: { value: StorageArea; label: string }[] = [
  { value: 'local', label: 'localStorage' },
  { value: 'session', label: 'sessionStorage' },
];

/** The Profiles view lists both storage areas together, each row labelled. */
const STORAGE_TARGETS = ['local', 'session'] as const;

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

/** Draft state for the row being edited (or the new-key form). */
interface Draft {
  key: string;
  value: string;
  /** True for "+ Add key" — the key field is editable only when adding. */
  isNew: boolean;
}

export function StorageTab({ autoReload, onAutoReloadChange }: Props): ReactElement {
  const t = useT('storage');
  const tc = useT('common');
  const tp = useT('profiles');
  const errorText = useErrorText();
  const [area, setArea] = useState<StorageArea>('local');
  // The Profiles segment swaps the list out; `area` is remembered underneath so a
  // new profile still defaults to the area you were last looking at.
  const [showProfiles, setShowProfiles] = useState(false);
  const [snapshot, setSnapshot] = useState<WebStorageSnapshot | null>(null);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  // Bumped after every write so the profile chips re-read the live value.
  const [nonce, setNonce] = useState(0);
  // Handed to ProfileList when a row's "+ Profile" button is pressed.
  const [profileSeed, setProfileSeed] = useState<ValueProfile | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    const res = await sendRuntimeMessage<Result<WebStorageSnapshot>>({
      type: MESSAGE_TYPES.READ_WEB_STORAGE,
    });
    // Applied in a microtask (post-await), so this never runs synchronously
    // inside the mount effect below.
    if (res.ok) {
      setSnapshot(res.value);
      setError(null);
    } else {
      setSnapshot(null);
      setError(res.error);
    }
    setNonce((n) => n + 1);
  }, []);

  // Initial read. The async IIFE keeps every setState off the effect's
  // synchronous path (see react-hooks/set-state-in-effect).
  useEffect(() => {
    void (async () => {
      await refresh();
    })();
  }, [refresh]);

  // A destructive "Clear all" disarms itself after 3s, so a stray second click
  // later can't wipe the store (same pattern as the Site data tool).
  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);

  const items: StorageItem[] = snapshot ? snapshot[area] : [];
  // `localStorage` / `sessionStorage` — API names, never translated.
  const areaLabel = AREAS.find((a) => a.value === area)?.label ?? area;
  const q = query.trim().toLowerCase();
  const shown = q
    ? items.filter((i) => i.key.toLowerCase().includes(q) || i.value.toLowerCase().includes(q))
    : items;

  /**
   * Re-read the list, then (when enabled) reload the page so the site actually
   * picks the change up. The reload goes LAST so the panel is already showing
   * the new state before the tab navigates.
   */
  async function afterChange(changed: boolean): Promise<void> {
    await refresh();
    if (changed && autoReload) reloadActiveTab();
  }

  /** Write a key. `target` defaults to the selected area; a profile passes its own. */
  async function write(
    key: string,
    value: string,
    target: StorageArea = area
  ): Promise<string | null> {
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.WRITE_WEB_STORAGE,
      payload: { area: target, key, value },
    });
    await afterChange(res.ok);
    return res.ok ? null : res.error;
  }

  async function saveDraft(): Promise<void> {
    if (!draft) return;
    const key = draft.key.trim();
    if (key === '') {
      setError(t('enterKey'));
      return;
    }
    const failure = await write(key, draft.value);
    if (failure !== null) {
      setError(failure);
      return;
    }
    setDraft(null);
    setStatus(t('saved', { key }));
  }

  async function remove(key: string): Promise<void> {
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.REMOVE_WEB_STORAGE,
      payload: { area, key },
    });
    if (!res.ok) setError(res.error);
    else setStatus(t('removed', { key }));
    await afterChange(res.ok);
  }

  async function clearArea(): Promise<void> {
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.CLEAR_WEB_STORAGE,
      payload: { area },
    });
    setArmed(false);
    if (!res.ok) setError(res.error);
    else setStatus(t('cleared', { area: areaLabel }));
    await afterChange(res.ok);
  }

  /** Pretty-print the draft value when it is JSON (values are often stringified JSON). */
  function prettify(): void {
    if (!draft) return;
    const res = formatJson(draft.value);
    if (res.ok) setDraft({ ...draft, value: res.value });
    else setError(t('invalidJson'));
  }

  // Profiles are listed across BOTH areas, so read each one's live value from the
  // area it actually drives — not from whichever area is currently selected.
  const liveValue = (profile: ValueProfile): string | null => {
    const area_ = profile.target === 'session' ? 'session' : 'local';
    const list = snapshot ? snapshot[area_] : [];
    return list.find((i) => i.key === profile.key)?.value ?? null;
  };

  return (
    <div className="tab">
      <div className="row">
        <div className="chips">
          {AREAS.map((a) => (
            <button
              key={a.value}
              type="button"
              className={!showProfiles && area === a.value ? 'chip active' : 'chip'}
              onClick={() => {
                setArea(a.value);
                setShowProfiles(false);
                setDraft(null);
              }}
            >
              {a.label}
            </button>
          ))}
          <button
            type="button"
            className={showProfiles ? 'chip active' : 'chip'}
            onClick={() => {
              setShowProfiles(true);
              setDraft(null);
            }}
          >
            {tp('view')}
          </button>
        </div>
        <IconActionButton
          icon="↻"
          label={tc('refresh')}
          title={t('refreshTitle')}
          onClick={() => void refresh()}
        />
      </div>

      {snapshot && (
        <p className="hint dim" dir="ltr">
          {snapshot.origin}
        </p>
      )}

      {!showProfiles && (
        <div className="row">
          <input
            className="name-input"
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <IconActionButton
            icon="+"
            label={t('addKey')}
            className="primary"
            onClick={() => setDraft({ key: '', value: '', isNew: true })}
          />
          {armed ? (
            <button type="button" className="danger" onClick={() => void clearArea()}>
              {t('clearAllConfirm')}
            </button>
          ) : (
            <IconActionButton
              icon="✕"
              label={t('clearAll')}
              disabled={items.length === 0}
              onClick={() => setArmed(true)}
            />
          )}
        </div>
      )}

      <div className="row">
        <label className="checkbox-inline" title={t('autoReloadTitle')}>
          <input
            type="checkbox"
            checked={autoReload}
            onChange={(e) => onAutoReloadChange(e.target.checked)}
          />
          {t('autoReload')}
        </label>
        <IconActionButton
          icon="↻"
          label={t('reloadPage')}
          title={t('reloadPageTitle')}
          onClick={reloadActiveTab}
        />
      </div>

      {!showProfiles && draft && (
        <div className="profile-editor">
          <input
            className="name-input"
            placeholder={t('keyPlaceholder')}
            aria-label={t('keyAria')}
            dir="ltr"
            value={draft.key}
            disabled={!draft.isNew}
            onChange={(e) => setDraft({ ...draft, key: e.target.value })}
          />
          <textarea
            className="code-input"
            rows={5}
            spellCheck={false}
            aria-label={t('valueAria')}
            placeholder={t('valuePlaceholder')}
            value={draft.value}
            onChange={(e) => setDraft({ ...draft, value: e.target.value })}
          />
          <div className="row">
            <button type="button" className="primary" onClick={() => void saveDraft()}>
              {tc('save')}
            </button>
            <button type="button" onClick={() => setDraft(null)}>
              {tc('cancel')}
            </button>
            <button type="button" onClick={prettify} title={t('prettyJsonTitle')}>
              {t('prettyJson')}
            </button>
          </div>
        </div>
      )}

      {!showProfiles && snapshot && shown.length === 0 && (
        <p className="hint">
          {items.length === 0 ? t('nothingIn', { area: areaLabel }) : t('noMatch')}
        </p>
      )}

      {!showProfiles && (
        <ul className="kv-list">
          {shown.map((item) => (
            <li key={item.key} className="kv-row">
              <div className="kv-head">
                <code className="kv-key" dir="ltr" title={item.key}>
                  {item.key}
                </code>
                <span className="kv-actions">
                  <CopyButton text={item.value} />
                  <button
                    type="button"
                    title={t('profileTitle')}
                    onClick={() => {
                      setProfileSeed(profileFromEntry(area, item.key, item.value, nowMs()));
                      setShowProfiles(true); // jump to where the editor opens
                    }}
                  >
                    {tp('fromRow')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ key: item.key, value: item.value, isNew: false })}
                  >
                    {tc('edit')}
                  </button>
                  <button type="button" className="danger" onClick={() => void remove(item.key)}>
                    {tc('delete')}
                  </button>
                </span>
              </div>
              <code className="kv-value" dir="ltr" title={item.value}>
                {item.value || t('emptyValue')}
              </code>
            </li>
          ))}
        </ul>
      )}

      {showProfiles && (
        <ProfileList
          targets={STORAGE_TARGETS}
          newTarget={area}
          valuesNonce={nonce}
          seed={profileSeed}
          onSeedConsumed={() => setProfileSeed(null)}
          currentValue={liveValue}
          onApply={(profile, value) =>
            write(profile.key, value, profile.target === 'session' ? 'session' : 'local')
          }
        />
      )}

      {snapshot?.warnings.map((w, i) => {
        const coded = snapshot.warningCodes?.[i];
        return (
          <p key={w} className="hint">
            {coded ? errorText({ error: w, ...coded }) : w}
          </p>
        );
      })}
      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
