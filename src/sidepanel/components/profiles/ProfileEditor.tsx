import { useState } from 'react';
import type { ReactElement } from 'react';
import {
  parseValues,
  PROFILE_TARGET_LABELS,
  profileProblem,
  validateProfile,
  valuesToText,
  wrapValue,
} from '@/shared/profiles';
import type { ValueProfile } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';

interface Props {
  initial: ValueProfile;
  onSave: (profile: ValueProfile) => void;
  onCancel: () => void;
}

/**
 * Create/edit one value profile. Prefix/suffix stay hidden behind "+ Add …"
 * (progressive disclosure) and show a live preview of what will actually be
 * written — the wrapping is otherwise invisible until you use it.
 */
export function ProfileEditor({ initial, onSave, onCancel }: Props): ReactElement {
  const t = useT('profiles');
  const tc = useT('common');
  const [draft, setDraft] = useState<ValueProfile>(initial);
  const [valuesText, setValuesText] = useState(valuesToText(initial.values));
  const [showPrefix, setShowPrefix] = useState(typeof initial.prefix === 'string');
  const [showSuffix, setShowSuffix] = useState(typeof initial.suffix === 'string');
  const [error, setError] = useState<string | null>(null);

  const isCookie = draft.target === 'cookie';
  const values = parseValues(valuesText);
  const sample = values[0] ?? t('sampleValue');
  const preview = wrapValue(
    {
      ...(showPrefix ? { prefix: draft.prefix ?? '' } : {}),
      ...(showSuffix ? { suffix: draft.suffix ?? '' } : {}),
    },
    sample
  );

  function save(): void {
    const next: ValueProfile = { ...draft, values };
    if (showPrefix) next.prefix = draft.prefix ?? '';
    else delete next.prefix;
    if (showSuffix) next.suffix = draft.suffix ?? '';
    else delete next.suffix;
    const checked = validateProfile(next);
    if (!checked.ok) {
      const problem = profileProblem(next);
      setError(problem ? t(`error.${problem}`) : checked.error);
      return;
    }
    onSave(checked.value);
  }

  return (
    <div className="profile-editor">
      <input
        className="name-input"
        placeholder={t('namePlaceholder')}
        aria-label={t('nameAria')}
        value={draft.name}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
      />
      <div className="step-target">
        {!isCookie && (
          <select
            aria-label={t('areaAria')}
            value={draft.target}
            onChange={(e) =>
              setDraft({ ...draft, target: e.target.value as ValueProfile['target'] })
            }
          >
            <option value="local">{PROFILE_TARGET_LABELS.local}</option>
            <option value="session">{PROFILE_TARGET_LABELS.session}</option>
          </select>
        )}
        <input
          className="name-input"
          placeholder={isCookie ? t('cookieName') : t('storageKey')}
          aria-label={isCookie ? t('cookieName') : t('storageKey')}
          dir="ltr"
          value={draft.key}
          onChange={(e) => setDraft({ ...draft, key: e.target.value })}
        />
        {isCookie && (
          <input
            className="name-input"
            placeholder={t('pathPlaceholder')}
            aria-label={t('pathAria')}
            dir="ltr"
            value={draft.path ?? ''}
            onChange={(e) => setDraft({ ...draft, path: e.target.value })}
          />
        )}
      </div>
      <textarea
        className="code-input"
        rows={4}
        spellCheck={false}
        aria-label={t('valuesAria')}
        placeholder={t('valuesPlaceholder')}
        value={valuesText}
        onChange={(e) => setValuesText(e.target.value)}
      />

      <div className="row">
        {!showPrefix && (
          <button type="button" onClick={() => setShowPrefix(true)}>
            {t('addPrefix')}
          </button>
        )}
        {!showSuffix && (
          <button type="button" onClick={() => setShowSuffix(true)}>
            {t('addSuffix')}
          </button>
        )}
        {!showPrefix && !showSuffix && <span className="hint">{t('wrapHint')}</span>}
      </div>
      {(showPrefix || showSuffix) && (
        <div className="step-target">
          {showPrefix && (
            <input
              className="name-input"
              placeholder={t('prefixPlaceholder')}
              aria-label={t('prefixAria')}
              dir="ltr"
              value={draft.prefix ?? ''}
              onChange={(e) => setDraft({ ...draft, prefix: e.target.value })}
            />
          )}
          {showSuffix && (
            <input
              className="name-input"
              placeholder={t('suffixPlaceholder')}
              aria-label={t('suffixAria')}
              dir="ltr"
              value={draft.suffix ?? ''}
              onChange={(e) => setDraft({ ...draft, suffix: e.target.value })}
            />
          )}
          <button
            type="button"
            title={t('removeWrapping')}
            aria-label={t('removeWrapping')}
            onClick={() => {
              setShowPrefix(false);
              setShowSuffix(false);
            }}
          >
            ✕
          </button>
        </div>
      )}
      {(showPrefix || showSuffix) && (
        <p className="hint dim">{t.rich('writtenAs', { preview: <code>{preview}</code> })}</p>
      )}

      <div className="row">
        <button type="button" className="primary" onClick={save}>
          {t('saveProfile')}
        </button>
        <button type="button" onClick={onCancel}>
          {tc('cancel')}
        </button>
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          {t('enabled')}
        </label>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
