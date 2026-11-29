import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { decodeJwt, describeClaim, isDateClaim, jwtTimeStatus } from '@/shared/tools/jwt';
import type { DecodedJwt } from '@/shared/tools/jwt';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useI18n, useT } from '@/sidepanel/i18n';

/** A token prefix as the textarea's placeholder — a technical sample, not prose. */
const TOKEN_PLACEHOLDER = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…';

/**
 * Human duration for a signed second-count in the UI language, e.g. 3661 →
 * "1h 1m" (en) / "1 Std., 1 Min." (de) — CLDR narrow units joined as a unit list.
 */
function humanizeSeconds(total: number, intlLocale: string): string {
  const abs = Math.abs(total);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const unit = (value: number, name: string): string =>
    new Intl.NumberFormat(intlLocale, { style: 'unit', unit: name, unitDisplay: 'narrow' }).format(
      value
    );
  const parts: string[] = [];
  if (days) parts.push(unit(days, 'day'));
  if (hours) parts.push(unit(hours, 'hour'));
  if (mins) parts.push(unit(mins, 'minute'));
  if (!days && !hours) parts.push(unit(secs, 'second'));
  return new Intl.ListFormat(intlLocale, { type: 'unit', style: 'narrow' }).format(parts);
}

/** Render one claim value for the table (dates get their ISO form appended). */
function renderValue(name: string, value: unknown): string {
  if (isDateClaim(name) && typeof value === 'number') {
    return `${value} · ${new Date(value * 1000).toISOString()}`;
  }
  if (typeof value === 'object' && value !== null) return JSON.stringify(value);
  return String(value);
}

function ClaimTable({ claims }: { claims: Record<string, unknown> }): ReactElement {
  const t = useT('tool-jwt');
  const entries = Object.entries(claims);
  if (entries.length === 0) return <p className="hint dim">{t('noClaims')}</p>;
  return (
    <div className="data-list">
      {entries.map(([key, value]) => {
        // Only claims the module knows get a description; translate on the claim name.
        const desc = describeClaim(key) === null ? null : t.dyn(`claim.${key}`);
        return (
          <div className="data-row" key={key}>
            <span className="data-key" dir="ltr">
              {key}
              {desc !== null && <span className="dim"> · {desc}</span>}
            </span>
            <span className="data-value" dir="ltr">
              {renderValue(key, value)}
            </span>
            <CopyButton text={renderValue(key, value)} />
          </div>
        );
      })}
    </div>
  );
}

function StatusBadges({
  payload,
  nowSec,
}: {
  payload: Record<string, unknown>;
  nowSec: number;
}): ReactElement | null {
  const t = useT('tool-jwt');
  const { intlLocale } = useI18n();
  const status = jwtTimeStatus(payload, nowSec);
  const badges: ReactElement[] = [];
  if (status.notYetValid === true && status.validInSec !== null) {
    badges.push(
      <span className="badge conflict" key="nbf">
        {t('notValidFor', { duration: humanizeSeconds(status.validInSec, intlLocale) })}
      </span>
    );
  }
  if (status.expired === true && status.expiresInSec !== null) {
    badges.push(
      <span className="badge fail" key="exp">
        {t('expiredAgo', { duration: humanizeSeconds(status.expiresInSec, intlLocale) })}
      </span>
    );
  } else if (status.expired === false && status.expiresInSec !== null) {
    badges.push(
      <span className="badge pass" key="exp">
        {t('expiresIn', { duration: humanizeSeconds(status.expiresInSec, intlLocale) })}
      </span>
    );
  }
  if (status.expired === null && status.notYetValid === null) {
    badges.push(
      <span className="badge dim" key="none">
        {t('noExpNbf')}
      </span>
    );
  }
  if (badges.length === 0) return null;
  return <div className="swatch-row">{badges}</div>;
}

function Decoded({ jwt, nowSec }: { jwt: DecodedJwt; nowSec: number }): ReactElement {
  const t = useT('tool-jwt');
  return (
    <>
      <StatusBadges payload={jwt.payload} nowSec={nowSec} />

      <h3 className="section-title">{t('header')}</h3>
      <ClaimTable claims={jwt.header} />

      <h3 className="section-title">{t('payload')}</h3>
      <ClaimTable claims={jwt.payload} />

      <h3 className="section-title">{t('signature')}</h3>
      <p className="hint">{t('signatureHint')}</p>
      <div className="snippet-row">
        <div className="snippet-head">
          <span className="snippet-fw">{t('signatureSegment')}</span>
          <CopyButton text={jwt.signature} />
        </div>
        <code className="snippet-code" dir="ltr">
          {jwt.signature || t('noSignature')}
        </code>
      </div>
    </>
  );
}

export function JwtTool(): ReactElement {
  const t = useT('tool-jwt');
  const [input, setInput] = useState('');
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const result = useMemo(() => (input.trim() === '' ? null : decodeJwt(input)), [input]);

  // Tick once a second so the exp/nbf countdowns stay live while a token is shown.
  useEffect(() => {
    if (result === null || !result.ok) return undefined;
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [result]);

  return (
    <>
      <p className="hint">{t('intro')}</p>
      <textarea
        className="name-input"
        dir="ltr"
        aria-label={t('inputAria')}
        style={{ width: '100%', minHeight: '80px', fontFamily: 'monospace', resize: 'vertical' }}
        placeholder={TOKEN_PLACEHOLDER}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
      />
      {result !== null &&
        (result.ok ? (
          <Decoded jwt={result.value} nowSec={nowSec} />
        ) : (
          <p className="error">{t.dyn(`error.${result.code}`)}</p>
        ))}
    </>
  );
}
