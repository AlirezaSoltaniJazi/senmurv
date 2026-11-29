import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '@/shared/constants';
import {
  DIAL_CODES,
  ensureFaker,
  generateTestData,
  RANDOM_NUMBER_LENGTH_MAX,
  RANDOM_NUMBER_LENGTH_MIN,
} from '@/shared/faker-data';
import { localeCountryName } from '@/shared/i18n/country-names';
import type { GeneratedData, Locale } from '@/shared/types';
import { useI18n, useT } from '@/sidepanel/i18n';
import { CopyButton } from './CopyButton';
import { IconActionButton } from './IconActionButton';

// Display order; each label is `field.<key>` in the `data` catalog.
const FIELDS: (keyof GeneratedData & string)[] = [
  'firstName',
  'lastName',
  'phone',
  'address',
  'city',
  'postalCode',
  'region',
  'email',
  'dateOfBirth',
  'uuid',
  'randomNumber',
];

interface Props {
  /** Digit count the random number field starts at on a fresh visit to this tab. */
  randomNumberLengthDefault: number;
}

export function GenerateDataTab({ randomNumberLengthDefault }: Props): ReactElement {
  const t = useT('data');
  const { language } = useI18n();
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [phoneWithCode, setPhoneWithCode] = useState(true);
  const [randomNumberLength, setRandomNumberLength] = useState(randomNumberLengthDefault);
  const [data, setData] = useState<GeneratedData | null>(null);

  // Prefs load asynchronously and this tab may already be mounted (Data is the
  // default tab) before they resolve — resync once the real default arrives.
  // Set during render (not an effect) per React's "adjusting state when a
  // prop changes" pattern: it bails out before committing a stale paint.
  const [prevDefault, setPrevDefault] = useState(randomNumberLengthDefault);
  if (randomNumberLengthDefault !== prevDefault) {
    setPrevDefault(randomNumberLengthDefault);
    setRandomNumberLength(randomNumberLengthDefault);
  }

  // First render: paint the shell instantly, then load the default locale's
  // faker chunk and fill in values (rather than blocking on it synchronously).
  useEffect(() => {
    let alive = true;
    void ensureFaker(DEFAULT_LOCALE).then(() => {
      if (alive) {
        setData(
          generateTestData(DEFAULT_LOCALE, {
            phoneWithCode: true,
            randomNumberLength: randomNumberLengthDefault,
          })
        );
      }
    });
    return () => {
      alive = false;
    };
    // Run once on mount only — the render-time sync above keeps
    // randomNumberLength itself correct if the prop resolves after this fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function regenerate(
    nextLocale: Locale = locale,
    withCode: boolean = phoneWithCode,
    numberLength: number = randomNumberLength
  ): void {
    void ensureFaker(nextLocale).then(() =>
      setData(
        generateTestData(nextLocale, { phoneWithCode: withCode, randomNumberLength: numberLength })
      )
    );
  }

  function changeRandomNumberLength(raw: string): void {
    const n = Math.min(
      RANDOM_NUMBER_LENGTH_MAX,
      Math.max(RANDOM_NUMBER_LENGTH_MIN, Math.floor(Number(raw)) || RANDOM_NUMBER_LENGTH_MIN)
    );
    setRandomNumberLength(n);
    regenerate(locale, phoneWithCode, n);
  }

  return (
    <div className="tab">
      <div className="row">
        <label className="field-label" htmlFor="locale-select">
          {t('locale')}
        </label>
        <select
          id="locale-select"
          value={locale}
          onChange={(e) => {
            setLocale(e.target.value as Locale);
            regenerate(e.target.value as Locale, phoneWithCode);
          }}
        >
          {SUPPORTED_LOCALES.map((l) => (
            <option key={l} value={l}>
              {localeCountryName(l, language)}
            </option>
          ))}
        </select>
        <IconActionButton
          icon="↻"
          label={t('regenerate')}
          className="primary"
          onClick={() => regenerate()}
        />
      </div>
      <label className="checkbox-inline">
        <input
          type="checkbox"
          checked={phoneWithCode}
          onChange={(e) => {
            setPhoneWithCode(e.target.checked);
            regenerate(locale, e.target.checked);
          }}
        />
        {t('phoneWithCode', { code: DIAL_CODES[locale] })}
      </label>
      <label className="checkbox-inline">
        {t('randomNumberLength')}
        <input
          type="number"
          className="name-input genarg-num"
          min={1}
          max={RANDOM_NUMBER_LENGTH_MAX}
          value={randomNumberLength}
          onChange={(e) => changeRandomNumberLength(e.target.value)}
        />
      </label>

      <ul className="data-list">
        {FIELDS.map((key) => {
          const value = data?.[key] ?? '';
          return (
            <li key={key} className="data-row">
              <span className="data-key">{t.dyn(`field.${key}`)}</span>
              {/* dir="auto": a Persian value reads right-to-left even in an English panel. */}
              <span className="data-value" dir="auto">
                {value || '…'}
              </span>
              <div className="copy-group">
                <CopyButton text={value} />
                {key === 'phone' && data && (
                  <CopyButton
                    text={data.phoneAlt}
                    label={phoneWithCode ? t('phoneNoCode') : t('phoneWithCodeShort')}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
