import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import {
  buildClearPlan,
  CLEAR_TYPES,
  isSessionDestroying,
  planNotices,
  PRESET_BUST_CACHE,
  PRESET_FRESH_VISITOR,
  scaleBytes,
} from '@/shared/tools/site-data';
import type { ClearPlan } from '@/shared/tools/site-data';
import type { ClearOutcome, ClearTypeId, Result, StorageProbe } from '@/shared/types';
import { useErrorText, useI18n, useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';

type T = TFunction<'tool-sitedata'>;

function Row({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="data-row">
      <span className="data-key">{label}</span>
      <span className="data-value" dir="auto">
        {value}
      </span>
    </div>
  );
}

/** Chrome's `usageDetails` keys that map onto a named row, so their bytes fold in. */
const MAPPED_DETAIL_KEYS = new Set(['caches', 'indexedDB', 'serviceWorkerRegistrations']);

/** Byte size in the UI language ("1.5 KB" / "1,5 kB"), 1024-based like DevTools. */
function formatSize(bytes: number | null, intlLocale: string, t: T): string {
  const scaled = scaleBytes(bytes);
  if (scaled === null) return t('unknown');
  return new Intl.NumberFormat(intlLocale, {
    style: 'unit',
    unit: scaled.unit,
    unitDisplay: 'short',
    minimumFractionDigits: scaled.fractionDigits,
    maximumFractionDigits: scaled.fractionDigits,
  }).format(scaled.value);
}

/** A clear type's display name (`type.<id>` in the catalog). */
function typeLabel(type: ClearTypeId, t: T): string {
  return t.dyn(`type.${type}`);
}

/** Several clear types as one localized list ("A, B and C"). */
function typeList(types: readonly ClearTypeId[], intlLocale: string, t: T): string {
  return new Intl.ListFormat(intlLocale, { type: 'conjunction' }).format(
    types.map((type) => typeLabel(type, t))
  );
}

/** What the user reads before destroying something — `planNotices` in the UI language. */
function describePlanText(plan: ClearPlan, intlLocale: string, t: T): string {
  return planNotices(plan)
    .map((notice) =>
      notice === 'clear'
        ? t('plan.clear', { types: typeList(plan.types, intlLocale, t), origin: plan.origin })
        : t.dyn(`plan.${notice}`, { button: t('clearAndReload') })
    )
    .join(' ');
}

function ProbeView({ probe }: { probe: StorageProbe }): ReactElement {
  const t = useT('tool-sitedata');
  const errorText = useErrorText();
  const { intlLocale } = useI18n();
  const size = (bytes: number | null): string => formatSize(bytes, intlLocale, t);

  /** "6 stores · 430 MB" — count and/or bytes, whichever we actually have. */
  const summary = (
    count: number | null,
    countKey: 'count.store' | 'count.database' | 'count.worker' | 'count.cookie' | null,
    bytes: number | null
  ): string | null => {
    const parts: string[] = [];
    if (count !== null && countKey !== null) parts.push(t(countKey, { count }));
    if (bytes !== null) parts.push(size(bytes));
    return parts.length === 0 ? null : parts.join(' · ');
  };

  const bytesFor = (key: string): number | null =>
    probe.details.find((d) => d.key === key)?.bytes ?? null;

  // One row per storage type, count and bytes merged. Anything Chrome reports
  // that we don't have a named row for (its own "other", browser-specific keys)
  // is listed after, so nothing is silently dropped.
  const rows: { label: string; value: string }[] = [];
  const push = (label: string, value: string | null): void => {
    if (value !== null) rows.push({ label, value });
  };
  push(typeLabel('cacheStorage', t), summary(probe.cacheCount, 'count.store', bytesFor('caches')));
  push(
    typeLabel('indexedDB', t),
    summary(probe.indexedDbCount, 'count.database', bytesFor('indexedDB'))
  );
  push(
    typeLabel('serviceWorkers', t),
    summary(probe.serviceWorkerCount, 'count.worker', bytesFor('serviceWorkerRegistrations'))
  );
  push(typeLabel('localStorage', t), summary(null, null, probe.localStorageBytes));
  push(typeLabel('sessionStorage', t), summary(null, null, probe.sessionStorageBytes));
  push(t('row.cookiesNonHttpOnly'), summary(probe.cookieCount, 'count.cookie', null));
  for (const d of probe.details) {
    // Chrome's own usageDetails keys — technical identifiers, shown verbatim.
    if (!MAPPED_DETAIL_KEYS.has(d.key)) push(d.key, size(d.bytes));
  }

  return (
    <>
      <div className="data-list">
        <Row label={t('row.origin')} value={probe.origin} />
        <Row
          label={t('row.quotaUsed')}
          value={
            probe.quota === null
              ? size(probe.usage)
              : t('usageOfQuota', { usage: size(probe.usage), quota: size(probe.quota) })
          }
        />
        {rows.map((r) => (
          <Row key={r.label} label={r.label} value={r.value} />
        ))}
      </div>
      {!probe.isSecureContext && (
        <p className="hint">
          {t.rich('insecureContext', { localhost: <code dir="ltr">{'http://localhost'}</code> })}
        </p>
      )}
      {probe.warnings.map((w, i) => {
        const coded = probe.warningCodes?.[i];
        return (
          <p className="hint" key={w}>
            {coded ? errorText({ error: w, ...coded }) : w}
          </p>
        );
      })}
    </>
  );
}

interface Props {
  /** Seconds the "click again to confirm" window stays armed. */
  confirmSeconds: number;
}

export function SiteDataTool({ confirmSeconds }: Props): ReactElement {
  const t = useT('tool-sitedata');
  const errorText = useErrorText();
  const tc = useT('common');
  const { intlLocale } = useI18n();
  const confirmMs = confirmSeconds * 1000;
  const [probe, setProbe] = useState<StorageProbe | null>(null);
  const [types, setTypes] = useState<ClearTypeId[]>([...PRESET_BUST_CACHE]);
  const [shouldReload, setShouldReload] = useState(true);
  const [outcome, setOutcome] = useState<ClearOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [armedUntil, setArmedUntil] = useState(0);

  const refresh = useCallback(async (): Promise<void> => {
    const res = await sendRuntimeMessage<Result<StorageProbe>>({
      type: MESSAGE_TYPES.PROBE_SITE_STORAGE,
    });
    if (res.ok) {
      setProbe(res.value);
      setError(null);
    } else {
      setError(res.error);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await refresh();
    })();
  }, [refresh]);

  // The confirm disarms itself, so a half-finished decision cannot sit there
  // waiting to be clicked later by accident.
  useEffect(() => {
    if (armedUntil === 0) return undefined;
    const timer = setTimeout(() => setArmedUntil(0), confirmMs);
    return () => clearTimeout(timer);
  }, [armedUntil, confirmMs]);

  const plan = probe === null ? null : buildClearPlan(probe.origin, types);
  const needsConfirm = isSessionDestroying(types);
  const isArmed = armedUntil > 0;

  function toggle(type: ClearTypeId): void {
    setArmedUntil(0);
    setTypes((prev) => (prev.includes(type) ? prev.filter((x) => x !== type) : [...prev, type]));
  }

  function applyPreset(preset: readonly ClearTypeId[]): void {
    setArmedUntil(0);
    setTypes([...preset]);
  }

  async function clear(): Promise<void> {
    if (needsConfirm && !isArmed) {
      setArmedUntil(Date.now() + confirmMs);
      return;
    }
    setArmedUntil(0);
    setError(null);
    setIsBusy(true);
    const res = await sendRuntimeMessage<Result<ClearOutcome>>({
      type: MESSAGE_TYPES.CLEAR_SITE_DATA,
      payload: { types, shouldReload },
    });
    setIsBusy(false);
    if (res.ok) {
      setOutcome(res.value);
      await refresh();
    } else {
      setError(res.error);
    }
  }

  return (
    <>
      <div className="row">
        <button type="button" onClick={() => void refresh()} disabled={isBusy}>
          ↻ {tc('refresh')}
        </button>
        <button type="button" onClick={() => applyPreset(PRESET_BUST_CACHE)}>
          {t('preset.bustCache')}
        </button>
        <button type="button" onClick={() => applyPreset(PRESET_FRESH_VISITOR)}>
          {t('preset.freshVisitor')}
        </button>
      </div>

      {error !== null && <p className="error">{error}</p>}
      {probe !== null && <ProbeView probe={probe} />}

      <h3 className="section-title">{t('whatToClear')}</h3>
      {CLEAR_TYPES.map((type) => (
        <label className="checkbox-inline" key={type}>
          <input type="checkbox" checked={types.includes(type)} onChange={() => toggle(type)} />
          {typeLabel(type, t)}
        </label>
      ))}
      <label className="checkbox-inline">
        <input
          type="checkbox"
          checked={shouldReload}
          onChange={(e) => setShouldReload(e.target.checked)}
        />
        {t('hardReload')}
      </label>

      {plan !== null && plan.ok && (
        <p className="hint">{describePlanText(plan.value, intlLocale, t)}</p>
      )}
      {plan !== null && !plan.ok && (
        // The only failure a user can cause here is an empty selection; the rest
        // (a non-http origin) are coded failures from the module, translated by code.
        <p className="hint">{types.length === 0 ? t('plan.empty') : errorText(plan)}</p>
      )}

      <div className="row">
        <button
          type="button"
          className={isArmed ? 'danger' : 'primary'}
          disabled={isBusy || plan === null || !plan.ok}
          onClick={() => void clear()}
        >
          {isArmed ? t('reallyClear') : shouldReload ? t('clearAndReload') : t('clear')}
        </button>
      </div>

      {outcome !== null && (
        <div className="data-list">
          <Row
            label={t('row.cleared')}
            value={
              outcome.cleared.length === 0 ? t('nothing') : typeList(outcome.cleared, intlLocale, t)
            }
          />
          {outcome.didReload && <Row label={t('row.page')} value={t('hardReloaded')} />}
        </div>
      )}
      {outcome?.skipped.map((s) => (
        <p className="error" key={s.type}>
          {t('skipped', {
            type: typeLabel(s.type, t),
            reason: errorText({ error: s.reason, ...s }),
          })}
        </p>
      ))}
    </>
  );
}
