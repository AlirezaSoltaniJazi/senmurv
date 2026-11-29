import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import { configForRegion, findRegion, REGIONS } from '@/shared/tools/region';
import type { RegionPreset } from '@/shared/tools/region';
import type { RegionConfig, Result } from '@/shared/types';
import { useRegionPresetLabel } from '@/sidepanel/region-label';
import { useT } from '@/sidepanel/i18n';

const FIRST = REGIONS[0] as RegionPreset;

type RegionState = { active: boolean; config: RegionConfig | null };

/** What the page is emulating right now: a known preset, or a bare tz + locale. */
type ActiveRegion = { preset: RegionPreset } | { timezone: string; locale: string };

/** The last action's outcome, kept as data so it re-renders in a new UI language. */
type Status = { kind: 'applied'; preset: RegionPreset } | { kind: 'restored' };

/** The local time in a preset's region at instant `now`, formatted in the panel. */
function previewTime(preset: RegionPreset, now: number): string {
  try {
    return new Date(now).toLocaleString(preset.locale, {
      timeZone: preset.timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return new Date(now).toLocaleString();
  }
}

export function RegionTool(): ReactElement {
  const t = useT('tool-region');
  const regionLabel = useRegionPresetLabel();
  const tc = useT('common');
  const [regionId, setRegionId] = useState(FIRST.id);
  const [includeGeo, setIncludeGeo] = useState(true);
  const [active, setActive] = useState(false);
  const [activeRegion, setActiveRegion] = useState<ActiveRegion | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const preset = findRegion(regionId) ?? FIRST;

  async function refreshState(): Promise<void> {
    const res = await sendRuntimeMessage<Result<RegionState>>({
      type: MESSAGE_TYPES.GET_REGION_STATE,
    });
    if (!res.ok) return;
    setActive(res.value.active);
    const cfg = res.value.config;
    if (res.value.active && cfg) {
      const match = REGIONS.find((r) => r.timezone === cfg.timezone && r.locale === cfg.locale);
      setActiveRegion(match ? { preset: match } : { timezone: cfg.timezone, locale: cfg.locale });
    } else {
      setActiveRegion(null);
    }
  }

  useEffect(() => {
    void (async () => {
      await refreshState();
    })();
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  async function apply(): Promise<void> {
    setError(null);
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.APPLY_REGION,
      payload: { config: configForRegion(preset, includeGeo) },
    });
    if (res.ok) {
      setStatus({ kind: 'applied', preset });
      void refreshState();
    } else {
      setError(res.error);
    }
  }

  async function restore(): Promise<void> {
    setError(null);
    const res = await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.RESTORE_REGION });
    if (res.ok) {
      setStatus({ kind: 'restored' });
      void refreshState();
    } else {
      setError(res.error);
    }
  }

  const activeLabel =
    activeRegion === null
      ? null
      : 'preset' in activeRegion
        ? regionLabel(activeRegion.preset)
        : `${activeRegion.timezone} · ${activeRegion.locale}`;

  return (
    <>
      <p className="hint">
        {t.rich('intro', {
          clock: <strong>{t('clock')}</strong>,
          timezone: <strong>{t('timezone')}</strong>,
          locale: <strong>{t('locale')}</strong>,
          geolocation: <strong>{t('geolocation')}</strong>,
          intl: <code dir="ltr">{'Intl'}</code>,
        })}
      </p>

      {active && activeLabel !== null && (
        <div className="status">{t('currentlyEmulating', { region: activeLabel })}</div>
      )}

      <div className="data-list">
        <div className="data-row">
          <span className="data-key">{t('region')}</span>
          <select
            aria-label={t('region')}
            value={regionId}
            onChange={(e) => setRegionId(e.target.value)}
          >
            {REGIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {regionLabel(r)}
              </option>
            ))}
          </select>
        </div>
        <div className="data-row">
          <span className="data-key">{t('localTime')}</span>
          <span className="data-value" dir="ltr">
            {previewTime(preset, now)} · {preset.locale}
          </span>
        </div>
        <div className="data-row">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={includeGeo}
              onChange={(e) => setIncludeGeo(e.target.checked)}
            />
            {t('spoofGeo', {
              // Coordinates stay in fixed decimal-point form: a locale comma
              // decimal would collide with the "lat, lon" separator.
              lat: preset.lat.toFixed(2),
              lon: preset.lon.toFixed(2),
            })}
          </label>
        </div>
      </div>

      <div className="row">
        <button type="button" className="primary" onClick={() => void apply()}>
          {active ? t('switchRegion') : tc('apply')}
        </button>
        <button type="button" disabled={!active} onClick={() => void restore()}>
          {t('restore')}
        </button>
      </div>

      <div className="stack-warn">
        {t.rich('clientSideOnly', {
          title: <strong>{t('clientSideOnlyTitle')}</strong>,
          not: <em>{t('not')}</em>,
          header: <code dir="ltr">{'Accept-Language'}</code>,
        })}
      </div>

      {status && (
        <p className="status">
          {status.kind === 'applied'
            ? t('applied', { region: regionLabel(status.preset) })
            : t('restored')}
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </>
  );
}
