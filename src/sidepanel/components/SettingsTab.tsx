import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement, ReactNode } from 'react';
import {
  ACCOUNT_APPLY_RESULT_DISPLAY_SECONDS_MAX,
  ACCOUNT_APPLY_RESULT_DISPLAY_SECONDS_MIN,
  ACCOUNT_LOGIN_ERROR_DISPLAY_SECONDS_MAX,
  ACCOUNT_LOGIN_ERROR_DISPLAY_SECONDS_MIN,
  ACCOUNT_TOOLTIP_DELAY_SECONDS_MAX,
  ACCOUNT_TOOLTIP_DELAY_SECONDS_MIN,
  FIND_TIMEOUT_SECONDS_MAX,
  FIND_TIMEOUT_SECONDS_MIN,
  FONT_PRESET_ZOOM,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  FONT_SCALE_STEP,
  HUD_SECONDS_MAX,
  HUD_SECONDS_MIN,
  LOCATOR_ADDED_CONFIRM_SECONDS_MAX,
  LOCATOR_ADDED_CONFIRM_SECONDS_MIN,
  LOGICAL_NAMES_MAX_MAX,
  LOGICAL_NAMES_MAX_MIN,
  LOGIN_PREFILL_DELAY_SECONDS_MAX,
  LOGIN_PREFILL_DELAY_SECONDS_MIN,
  MATCH_HIGHLIGHT_MAX_MAX,
  MATCH_HIGHLIGHT_MAX_MIN,
  MAX_PINNED_TOOLS_MAX,
  MAX_PINNED_TOOLS_MIN,
  NAVIGATE_TIMEOUT_SECONDS_MAX,
  NAVIGATE_TIMEOUT_SECONDS_MIN,
  NOTES_AUTOSAVE_MS_MAX,
  NOTES_AUTOSAVE_MS_MIN,
  SITE_DATA_CONFIRM_SECONDS_MAX,
  SITE_DATA_CONFIRM_SECONDS_MIN,
  TAB_ORDER_MAX_STOPS_MAX,
  TAB_ORDER_MAX_STOPS_MIN,
} from '@/shared/constants';
import { RANDOM_NUMBER_LENGTH_MAX, RANDOM_NUMBER_LENGTH_MIN } from '@/shared/faker-data';
import { SETTINGS, SETTINGS_SECTIONS } from '@/shared/settings-index';
import type { SettingId, SettingsSection } from '@/shared/settings-index';
import { UI_LANGUAGE_INFO, UI_LANGUAGES, isUiLanguage } from '@/shared/i18n/languages';
import type { UiLanguage } from '@/shared/i18n/languages';
import type { FontSize } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import { TagManager } from './TagManager';

interface Props {
  fontSize: FontSize;
  onFontSizeChange: (size: FontSize) => void;
  /** Manual fine-tune zoom, or undefined when on a plain preset. */
  fontScale: number | undefined;
  onFontScaleChange: (scale: number) => void;
  /** Seconds the Flow run popup lingers before it auto-closes. */
  hudSeconds: number;
  onHudSecondsChange: (seconds: number) => void;
  /** Seconds a Flow step waits for its element before giving up. */
  findTimeoutSeconds: number;
  onFindTimeoutChange: (seconds: number) => void;
  /** Seconds a saved account must be hovered before its description tooltip appears. */
  accountTooltipDelaySeconds: number;
  onAccountTooltipDelayChange: (seconds: number) => void;
  /** Track-tag colour overrides (tag → palette index), and its setter. */
  tagColors: Record<string, number>;
  onTagColorsChange: (next: Record<string, number>) => void;
  /** How many tools can be pinned to the top of the Tools launcher at once. */
  maxPinnedTools: number;
  onMaxPinnedToolsChange: (n: number) => void;
  /** Cap on tab-order stops the Tab Order tool scans before giving up. */
  tabOrderMaxStops: number;
  onTabOrderMaxStopsChange: (n: number) => void;
  /** Cap on drawn locator-match badges (Locator tab's "highlight every match"). */
  matchHighlightMax: number;
  onMatchHighlightMaxChange: (n: number) => void;
  /** Cap on drawn Dynamics/Power Apps field labels (Logical Names tool). */
  logicalNamesMax: number;
  onLogicalNamesMaxChange: (n: number) => void;
  /** Seconds one-click Accounts login waits for the navigated page to finish loading. */
  navigateTimeoutSeconds: number;
  onNavigateTimeoutSecondsChange: (n: number) => void;
  /** Digit count the Data tab's random number field starts at on a fresh visit. */
  randomNumberLengthDefault: number;
  onRandomNumberLengthDefaultChange: (n: number) => void;
  /** Seconds the Site data tool's "click again to confirm" window stays armed. */
  siteDataConfirmSeconds: number;
  onSiteDataConfirmSecondsChange: (n: number) => void;
  /** Seconds an Accounts login-error banner stays visible. */
  accountLoginErrorDisplaySeconds: number;
  onAccountLoginErrorDisplaySecondsChange: (n: number) => void;
  /** Seconds an Accounts "Apply to group(s)" result banner stays visible. */
  accountApplyResultDisplaySeconds: number;
  onAccountApplyResultDisplaySecondsChange: (n: number) => void;
  /** Milliseconds a Notes draft sits idle before autosaving. */
  notesAutosaveMs: number;
  onNotesAutosaveMsChange: (n: number) => void;
  /** Seconds one-click Accounts login waits after page load before filling the form. */
  loginPrefillDelaySeconds: number;
  onLoginPrefillDelaySecondsChange: (n: number) => void;
  /** Seconds the Locator tab's "Added!" confirmation stays visible. */
  locatorAddedConfirmSeconds: number;
  onLocatorAddedConfirmSecondsChange: (n: number) => void;
  /** Side-panel UI language, and its setter (persists the pref). */
  language: UiLanguage;
  onLanguageChange: (language: UiLanguage) => void;
  /** A setting to open and highlight on mount (from Search / Guide), or null. */
  focusSetting: SettingId | null;
  onFocusConsumed: () => void;
}

const FONT_SIZES: FontSize[] = ['xsmall', 'small', 'medium', 'large', 'xlarge'];

/**
 * One setting's anchor: Search / Guide scroll to `[data-setting="<id>"]` and
 * flash it. Keeps the tab's 10px rhythm between its row and its hint.
 */
function SettingBlock({ id, children }: { id: SettingId; children: ReactNode }): ReactElement {
  return (
    <div className="setting-block" data-setting={id}>
      {children}
    </div>
  );
}

/** A labelled, bounded number input — clamped and rounded to whole numbers on change. */
function NumberSetting({
  id,
  min,
  max,
  value,
  onChange,
}: {
  id: SettingId;
  min: number;
  max: number;
  value: number;
  onChange: (n: number) => void;
}): ReactElement {
  const t = useT('settings');
  return (
    <SettingBlock id={id}>
      <div className="setting-row">
        <label className="setting-label" htmlFor={id}>
          {t.dyn(`${id}.label`)}
        </label>
        <input
          id={id}
          className="hud-seconds"
          type="number"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const n = Math.round(Number(e.target.value));
            if (!Number.isFinite(n)) return;
            onChange(Math.min(max, Math.max(min, n)));
          }}
        />
      </div>
      <p className="hint">{t.dyn(`${id}.hint`)}</p>
    </SettingBlock>
  );
}

/** Settings tab — one section at a time, picked via the chip row. */
export function SettingsTab({
  fontSize,
  onFontSizeChange,
  fontScale,
  onFontScaleChange,
  hudSeconds,
  onHudSecondsChange,
  findTimeoutSeconds,
  onFindTimeoutChange,
  accountTooltipDelaySeconds,
  onAccountTooltipDelayChange,
  tagColors,
  onTagColorsChange,
  maxPinnedTools,
  onMaxPinnedToolsChange,
  tabOrderMaxStops,
  onTabOrderMaxStopsChange,
  matchHighlightMax,
  onMatchHighlightMaxChange,
  logicalNamesMax,
  onLogicalNamesMaxChange,
  navigateTimeoutSeconds,
  onNavigateTimeoutSecondsChange,
  randomNumberLengthDefault,
  onRandomNumberLengthDefaultChange,
  siteDataConfirmSeconds,
  onSiteDataConfirmSecondsChange,
  accountLoginErrorDisplaySeconds,
  onAccountLoginErrorDisplaySecondsChange,
  accountApplyResultDisplaySeconds,
  onAccountApplyResultDisplaySecondsChange,
  notesAutosaveMs,
  onNotesAutosaveMsChange,
  loginPrefillDelaySeconds,
  onLoginPrefillDelaySecondsChange,
  locatorAddedConfirmSeconds,
  onLocatorAddedConfirmSecondsChange,
  language,
  onLanguageChange,
  focusSetting,
  onFocusConsumed,
}: Props): ReactElement {
  const t = useT('settings');
  // The slider sits at the manual scale when set, else the active preset's zoom.
  const sliderValue = fontScale ?? FONT_PRESET_ZOOM[fontSize];
  const [section, setSection] = useState<SettingsSection>(
    focusSetting ? SETTINGS[focusSetting].section : 'appearance'
  );
  const rootRef = useRef<HTMLDivElement>(null);

  // Arriving from Search / Guide: open the setting's section (render-time
  // adjust, so a focus change while mounted also switches section), then
  // scroll to it, flash it and focus its input once it has rendered.
  const [prevFocus, setPrevFocus] = useState<SettingId | null>(focusSetting);
  if (focusSetting !== prevFocus) {
    setPrevFocus(focusSetting);
    if (focusSetting) setSection(SETTINGS[focusSetting].section);
  }
  useEffect(() => {
    if (!focusSetting) return undefined;
    // Next frame: App's scroll-to-top on a tab switch is a PARENT effect, so it
    // runs after this one and would otherwise undo the scroll.
    const raf = requestAnimationFrame(() => {
      const block = rootRef.current?.querySelector<HTMLElement>(`[data-setting="${focusSetting}"]`);
      if (block) {
        block.scrollIntoView({ block: 'center' });
        block.classList.remove('flash');
        void block.offsetWidth; // restart the animation on a repeat visit
        block.classList.add('flash');
        block.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
      }
      onFocusConsumed();
    });
    return () => cancelAnimationFrame(raf);
  }, [focusSetting, section, onFocusConsumed]);

  return (
    <div className="tab" ref={rootRef}>
      <div className="chips">
        {SETTINGS_SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            className={section === s.key ? 'chip active' : 'chip'}
            onClick={() => setSection(s.key)}
          >
            {t.dyn(`section.${s.key}`)}
          </button>
        ))}
      </div>

      {section === 'appearance' && (
        <>
          <h3 className="section-title">{t('section.appearance')}</h3>
          <SettingBlock id="language">
            <div className="setting-row">
              <label className="setting-label" htmlFor="language">
                {t('language.label')}
              </label>
              <select
                id="language"
                className="name-input language-select"
                value={language}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => {
                  if (isUiLanguage(e.target.value)) onLanguageChange(e.target.value);
                }}
              >
                {UI_LANGUAGES.map((code) => {
                  const info = UI_LANGUAGE_INFO[code];
                  return (
                    <option key={code} value={code} lang={code} dir={info.dir}>
                      {code === 'en' ? info.nativeName : `${info.nativeName} — ${info.englishName}`}
                    </option>
                  );
                })}
              </select>
            </div>
            <p className="hint">{t('language.hint')}</p>
          </SettingBlock>
          <SettingBlock id="font-size">
            <div className="setting-row">
              <span className="setting-label">{t('font-size.label')}</span>
              <div className="chips">
                {FONT_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={
                      fontScale === undefined && fontSize === size ? 'chip active' : 'chip'
                    }
                    onClick={() => onFontSizeChange(size)}
                  >
                    {t(`fontSize.${size}`)}
                  </button>
                ))}
              </div>
            </div>
          </SettingBlock>
          <SettingBlock id="font-scale">
            <div className="setting-row">
              <span className="setting-label">{t('font-scale.label')}</span>
              <input
                className="font-scale"
                type="range"
                min={FONT_SCALE_MIN}
                max={FONT_SCALE_MAX}
                step={FONT_SCALE_STEP}
                value={sliderValue}
                aria-label={t('fineTuneAria')}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  onFontScaleChange(Number(e.target.value))
                }
              />
              <span className="font-scale-value">{Math.round(sliderValue * 100)}%</span>
            </div>
            <p className="hint">{t('font-scale.hint')}</p>
          </SettingBlock>
        </>
      )}

      {section === 'flow' && (
        <>
          <h3 className="section-title">{t('section.flow')}</h3>
          <NumberSetting
            id="hud-seconds"
            min={HUD_SECONDS_MIN}
            max={HUD_SECONDS_MAX}
            value={hudSeconds}
            onChange={onHudSecondsChange}
          />
          <NumberSetting
            id="find-timeout"
            min={FIND_TIMEOUT_SECONDS_MIN}
            max={FIND_TIMEOUT_SECONDS_MAX}
            value={findTimeoutSeconds}
            onChange={onFindTimeoutChange}
          />
        </>
      )}

      {section === 'accounts' && (
        <>
          <h3 className="section-title">{t('section.accounts')}</h3>
          <NumberSetting
            id="account-tooltip-delay"
            min={ACCOUNT_TOOLTIP_DELAY_SECONDS_MIN}
            max={ACCOUNT_TOOLTIP_DELAY_SECONDS_MAX}
            value={accountTooltipDelaySeconds}
            onChange={onAccountTooltipDelayChange}
          />
          <NumberSetting
            id="navigate-timeout"
            min={NAVIGATE_TIMEOUT_SECONDS_MIN}
            max={NAVIGATE_TIMEOUT_SECONDS_MAX}
            value={navigateTimeoutSeconds}
            onChange={onNavigateTimeoutSecondsChange}
          />
          <NumberSetting
            id="login-prefill-delay"
            min={LOGIN_PREFILL_DELAY_SECONDS_MIN}
            max={LOGIN_PREFILL_DELAY_SECONDS_MAX}
            value={loginPrefillDelaySeconds}
            onChange={onLoginPrefillDelaySecondsChange}
          />
          <NumberSetting
            id="login-error-display"
            min={ACCOUNT_LOGIN_ERROR_DISPLAY_SECONDS_MIN}
            max={ACCOUNT_LOGIN_ERROR_DISPLAY_SECONDS_MAX}
            value={accountLoginErrorDisplaySeconds}
            onChange={onAccountLoginErrorDisplaySecondsChange}
          />
          <NumberSetting
            id="apply-result-display"
            min={ACCOUNT_APPLY_RESULT_DISPLAY_SECONDS_MIN}
            max={ACCOUNT_APPLY_RESULT_DISPLAY_SECONDS_MAX}
            value={accountApplyResultDisplaySeconds}
            onChange={onAccountApplyResultDisplaySecondsChange}
          />
        </>
      )}

      {section === 'tools' && (
        <>
          <h3 className="section-title">{t('section.tools')}</h3>
          <NumberSetting
            id="max-pinned-tools"
            min={MAX_PINNED_TOOLS_MIN}
            max={MAX_PINNED_TOOLS_MAX}
            value={maxPinnedTools}
            onChange={onMaxPinnedToolsChange}
          />
          <NumberSetting
            id="tab-order-max-stops"
            min={TAB_ORDER_MAX_STOPS_MIN}
            max={TAB_ORDER_MAX_STOPS_MAX}
            value={tabOrderMaxStops}
            onChange={onTabOrderMaxStopsChange}
          />
          <NumberSetting
            id="logical-names-max"
            min={LOGICAL_NAMES_MAX_MIN}
            max={LOGICAL_NAMES_MAX_MAX}
            value={logicalNamesMax}
            onChange={onLogicalNamesMaxChange}
          />
          <NumberSetting
            id="site-data-confirm"
            min={SITE_DATA_CONFIRM_SECONDS_MIN}
            max={SITE_DATA_CONFIRM_SECONDS_MAX}
            value={siteDataConfirmSeconds}
            onChange={onSiteDataConfirmSecondsChange}
          />
        </>
      )}

      {section === 'locator' && (
        <>
          <h3 className="section-title">{t('section.locator')}</h3>
          <NumberSetting
            id="match-highlight-max"
            min={MATCH_HIGHLIGHT_MAX_MIN}
            max={MATCH_HIGHLIGHT_MAX_MAX}
            value={matchHighlightMax}
            onChange={onMatchHighlightMaxChange}
          />
          <NumberSetting
            id="locator-added-confirm"
            min={LOCATOR_ADDED_CONFIRM_SECONDS_MIN}
            max={LOCATOR_ADDED_CONFIRM_SECONDS_MAX}
            value={locatorAddedConfirmSeconds}
            onChange={onLocatorAddedConfirmSecondsChange}
          />
        </>
      )}

      {section === 'data' && (
        <>
          <h3 className="section-title">{t('section.data')}</h3>
          <NumberSetting
            id="random-number-length-default"
            min={RANDOM_NUMBER_LENGTH_MIN}
            max={RANDOM_NUMBER_LENGTH_MAX}
            value={randomNumberLengthDefault}
            onChange={onRandomNumberLengthDefaultChange}
          />
        </>
      )}

      {section === 'notes' && (
        <>
          <h3 className="section-title">{t('section.notes')}</h3>
          <NumberSetting
            id="notes-autosave-ms"
            min={NOTES_AUTOSAVE_MS_MIN}
            max={NOTES_AUTOSAVE_MS_MAX}
            value={notesAutosaveMs}
            onChange={onNotesAutosaveMsChange}
          />
        </>
      )}

      {section === 'tags' && (
        <>
          <h3 className="section-title">{t('track-tags.label')}</h3>
          <SettingBlock id="track-tags">
            <TagManager tagColors={tagColors} onTagColorsChange={onTagColorsChange} />
          </SettingBlock>
        </>
      )}
    </div>
  );
}
