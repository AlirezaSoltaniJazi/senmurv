import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { describeExpiry, matchesQuery, SAME_SITE_OPTIONS } from '@/shared/cookie-url';
import { sendRuntimeMessage } from '@/shared/messages';
import { profileFromEntry } from '@/shared/profiles';
import type { CookieEdit, CookieRow, CookieSameSite, Result, ValueProfile } from '@/shared/types';
import { useI18n, useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';
import { reloadActiveTab } from '@/sidepanel/tab-reload';
import { CopyButton } from './CopyButton';
import { IconActionButton } from './IconActionButton';
import { ProfileList } from './profiles/ProfileList';

interface Props {
  /** Reload the page after any successful cookie change (persisted preference). */
  autoReload: boolean;
  onAutoReloadChange: (next: boolean) => void;
}

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

/** This tab only ever lists cookie profiles. */
const COOKIE_TARGETS = ['cookie'] as const;

/** A draft in the editor: the writable fields plus whether the name is editable. */
interface Draft extends CookieEdit {
  isNew: boolean;
  /** `expirationDate` as a datetime-local string, or '' for a session cookie. */
  expiresAt: string;
}

function toLocalInput(seconds: number | null): string {
  if (seconds === null) return '';
  const d = new Date(seconds * 1000);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function draftFrom(row: CookieRow): Draft {
  return {
    isNew: false,
    name: row.name,
    value: row.value,
    path: row.path,
    secure: row.secure,
    httpOnly: row.httpOnly,
    sameSite: row.sameSite,
    expirationDate: row.expirationDate,
    expiresAt: toLocalInput(row.expirationDate),
  };
}

/** SameSite labels that are words, not attribute keywords (Lax / Strict stay verbatim). */
function sameSiteLabel(
  t: TFunction<'cookies'>,
  option: { value: CookieSameSite; label: string }
): string {
  if (option.value === 'unspecified') return t('sameSite.unspecified');
  if (option.value === 'no_restriction') return t('sameSite.noRestriction');
  return option.label;
}

/**
 * `describeExpiry` returns stable codes ("session", "expired", "2d", "3h", "45m");
 * map them onto translated forms for display.
 */
function expiryLabel(t: TFunction<'cookies'>, code: string): string {
  if (code === 'session') return t('expiry.session');
  if (code === 'expired') return t('expiry.expired');
  const m = /^(\d+)([dhm])$/.exec(code);
  if (!m) return code;
  const count = Number(m[1]);
  if (m[2] === 'd') return t('expiry.days', { count });
  if (m[2] === 'h') return t('expiry.hours', { count });
  return t('expiry.minutes', { count });
}

function emptyDraft(): Draft {
  return {
    isNew: true,
    name: '',
    value: '',
    path: '/',
    secure: false,
    httpOnly: false,
    sameSite: 'unspecified',
    expirationDate: null,
    expiresAt: '',
  };
}

export function CookiesTab({ autoReload, onAutoReloadChange }: Props): ReactElement {
  const t = useT('cookies');
  const tc = useT('common');
  const tp = useT('profiles');
  const { intlLocale } = useI18n();
  const [rows, setRows] = useState<CookieRow[]>([]);
  const [origin, setOrigin] = useState('');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [nonce, setNonce] = useState(0);
  // Handed to ProfileList when a row's "+ Profile" button is pressed.
  const [profileSeed, setProfileSeed] = useState<ValueProfile | null>(null);
  // The Profiles segment swaps the cookie list out for the switcher view.
  const [showProfiles, setShowProfiles] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    const res = await sendRuntimeMessage<Result<{ origin: string; rows: CookieRow[] }>>({
      type: MESSAGE_TYPES.LIST_COOKIES,
    });
    if (res.ok) {
      setRows(res.value.rows);
      setOrigin(res.value.origin);
      setError(null);
    } else {
      setRows([]);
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

  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);

  const shown = rows.filter((r) => matchesQuery(r, query));

  /**
   * Re-read the list, then (when enabled) reload the page so the site actually
   * picks the change up. The reload goes LAST so the panel is already showing
   * the new state before the tab navigates.
   */
  async function afterChange(changed: boolean): Promise<void> {
    await refresh();
    if (changed && autoReload) reloadActiveTab();
  }

  async function writeCookie(cookie: CookieEdit): Promise<string | null> {
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.SET_COOKIE,
      payload: { cookie },
    });
    await afterChange(res.ok);
    return res.ok ? null : res.error;
  }

  async function saveDraft(): Promise<void> {
    if (!draft) return;
    const expirationDate =
      draft.expiresAt === '' ? null : Math.floor(new Date(draft.expiresAt).getTime() / 1000);
    const failure = await writeCookie({
      name: draft.name,
      value: draft.value,
      path: draft.path,
      secure: draft.secure,
      httpOnly: draft.httpOnly,
      sameSite: draft.sameSite,
      expirationDate,
    });
    if (failure !== null) {
      setError(failure);
      return;
    }
    setDraft(null);
    setStatus(t('saved', { name: draft.name }));
  }

  async function remove(row: CookieRow): Promise<void> {
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.REMOVE_COOKIE,
      payload: { name: row.name, path: row.path },
    });
    if (!res.ok) setError(res.error);
    else setStatus(t('deleted', { name: row.name }));
    await afterChange(res.ok);
  }

  async function clearAll(): Promise<void> {
    const res = await sendRuntimeMessage<Result<number>>({ type: MESSAGE_TYPES.CLEAR_COOKIES });
    setArmed(false);
    if (!res.ok) setError(res.error);
    else setStatus(t('deletedAll', { count: res.value }));
    await afterChange(res.ok);
  }

  /** Profiles drive a cookie by name (path defaults to the profile's own path). */
  const liveValue = (profile: ValueProfile): string | null =>
    rows.find((r) => r.name === profile.key)?.value ?? null;

  const now = nowMs();

  /** Tooltip for the expiry badge: the absolute date, formatted for the UI language. */
  const expiryTitle = (row: CookieRow): string =>
    row.expirationDate === null
      ? t('expiryTitle.session')
      : t('expiryTitle.date', {
          date: new Date(row.expirationDate * 1000).toLocaleString(intlLocale),
        });

  return (
    <div className="tab">
      <div className="row">
        <div className="chips">
          <button
            type="button"
            className={showProfiles ? 'chip' : 'chip active'}
            onClick={() => setShowProfiles(false)}
          >
            {t('view.cookies')}
          </button>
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
      {origin && (
        <p className="hint dim" dir="ltr">
          {origin}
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
            label={t('addCookie')}
            className="primary"
            onClick={() => setDraft(emptyDraft())}
          />
          {armed ? (
            <button type="button" className="danger" onClick={() => void clearAll()}>
              {t('deleteAllConfirm')}
            </button>
          ) : (
            <IconActionButton
              icon="✕"
              label={t('deleteAll')}
              disabled={rows.length === 0}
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
          <div className="step-target">
            <input
              className="name-input"
              placeholder={t('namePlaceholder')}
              aria-label={t('nameAria')}
              dir="ltr"
              value={draft.name}
              disabled={!draft.isNew}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <input
              className="name-input"
              placeholder={t('pathPlaceholder')}
              aria-label={t('pathAria')}
              dir="ltr"
              value={draft.path}
              onChange={(e) => setDraft({ ...draft, path: e.target.value })}
            />
          </div>
          <textarea
            className="code-input"
            rows={3}
            spellCheck={false}
            aria-label={t('valueAria')}
            placeholder={t('valuePlaceholder')}
            value={draft.value}
            onChange={(e) => setDraft({ ...draft, value: e.target.value })}
          />
          <div className="step-target">
            <label className="field-label" htmlFor="cookie-samesite">
              SameSite
            </label>
            <select
              id="cookie-samesite"
              value={draft.sameSite}
              onChange={(e) => setDraft({ ...draft, sameSite: e.target.value as CookieSameSite })}
            >
              {SAME_SITE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {sameSiteLabel(t, o)}
                </option>
              ))}
            </select>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={draft.secure}
                onChange={(e) => setDraft({ ...draft, secure: e.target.checked })}
              />
              Secure
            </label>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={draft.httpOnly}
                onChange={(e) => setDraft({ ...draft, httpOnly: e.target.checked })}
              />
              HttpOnly
            </label>
          </div>
          <div className="step-target">
            <label className="field-label" htmlFor="cookie-expires">
              {t('expires')}
            </label>
            <input
              id="cookie-expires"
              className="name-input"
              type="datetime-local"
              value={draft.expiresAt}
              onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })}
            />
            <button
              type="button"
              title={t('sessionTitle')}
              onClick={() => setDraft({ ...draft, expiresAt: '' })}
            >
              {t('session')}
            </button>
          </div>
          <div className="row">
            <button type="button" className="primary" onClick={() => void saveDraft()}>
              {tc('save')}
            </button>
            <button type="button" onClick={() => setDraft(null)}>
              {tc('cancel')}
            </button>
          </div>
        </div>
      )}

      {!showProfiles && !error && shown.length === 0 && (
        <p className="hint">{rows.length === 0 ? t('noCookies') : t('noMatch')}</p>
      )}

      {!showProfiles && (
        <ul className="kv-list">
          {shown.map((row) => (
            <li key={`${row.name}@${row.domain}${row.path}`} className="kv-row">
              <div className="kv-head">
                <code className="kv-key" dir="ltr" title={row.domain + row.path}>
                  {row.name}
                </code>
                <span className="cookie-flags">
                  {row.httpOnly && (
                    <span className="badge dim" title={t('httpOnlyTitle')}>
                      HttpOnly
                    </span>
                  )}
                  {row.secure && (
                    <span className="badge dim" title={t('secureTitle')}>
                      Secure
                    </span>
                  )}
                  <span className="badge dim" title={expiryTitle(row)}>
                    {expiryLabel(t, describeExpiry(row, now))}
                  </span>
                </span>
                <span className="kv-actions">
                  <CopyButton text={row.value} />
                  <button
                    type="button"
                    title={t('profileTitle')}
                    onClick={() => {
                      setProfileSeed(
                        profileFromEntry('cookie', row.name, row.value, nowMs(), row.path)
                      );
                      setShowProfiles(true); // jump to where the editor opens
                    }}
                  >
                    {tp('fromRow')}
                  </button>
                  <button type="button" onClick={() => setDraft(draftFrom(row))}>
                    {tc('edit')}
                  </button>
                  <button type="button" className="danger" onClick={() => void remove(row)}>
                    {tc('delete')}
                  </button>
                </span>
              </div>
              <code className="kv-value" dir="ltr" title={row.value}>
                {row.value || t('emptyValue')}
              </code>
            </li>
          ))}
        </ul>
      )}

      {showProfiles && (
        <ProfileList
          targets={COOKIE_TARGETS}
          newTarget="cookie"
          valuesNonce={nonce}
          seed={profileSeed}
          onSeedConsumed={() => setProfileSeed(null)}
          currentValue={liveValue}
          onApply={(profile, value) =>
            writeCookie({
              name: profile.key,
              value,
              path: profile.path ?? '/',
              secure: false,
              httpOnly: false,
              sameSite: 'unspecified',
              expirationDate: null,
            })
          }
        />
      )}

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
