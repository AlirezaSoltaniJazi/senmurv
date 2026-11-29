import { useState } from 'react';
import type { ReactElement } from 'react';
import { PANEL_TABS } from '@/shared/panel-tabs';
import type { SearchTarget } from '@/shared/search';
import { SETTINGS, SETTINGS_SECTIONS } from '@/shared/settings-index';
import { TOOLS } from '@/shared/tools';
import { useT } from '@/sidepanel/i18n';

interface Props {
  /** Open what a guide entry describes (switch tab / open tool / focus setting). */
  onNavigate: (target: SearchTarget) => void;
}

type GuideSection = 'start' | 'tabs' | 'tools' | 'settings';

const SECTIONS: GuideSection[] = ['start', 'tabs', 'tools', 'settings'];

function OpenButton({ name, onClick }: { name: string; onClick: () => void }): ReactElement {
  const t = useT('guide');
  return (
    <button
      type="button"
      className="guide-open"
      onClick={onClick}
      aria-label={t('openAria', { name })}
    >
      {t('open')}
    </button>
  );
}

const ctrlOrCmd = (
  <>
    <kbd>Ctrl</kbd>/<kbd>⌘</kbd>
  </>
);

/**
 * What every tab, tool and setting does. Rendered from the same registries as
 * the nav, Tools launcher and Settings tab, so it can't fall out of date.
 */
export function GuideTab({ onNavigate }: Props): ReactElement {
  const t = useT('guide');
  const tTabs = useT('tabs');
  const tTools = useT('tools');
  const tSettings = useT('settings');
  const [section, setSection] = useState<GuideSection>('start');
  const tools = TOOLS.filter((x) => x.isReady);

  return (
    <div className="tab">
      <div className="chips">
        {SECTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className={section === s ? 'chip active' : 'chip'}
            onClick={() => setSection(s)}
          >
            {t(`section.${s}`)}
          </button>
        ))}
      </div>

      {section === 'start' && (
        <>
          <h3 className="section-title">{t('section.start')}</h3>
          <p className="guide-summary">{t('intro')}</p>
          <div className="guide-card">
            <strong>{t('find.title')}</strong>
            <ul className="guide-items">
              <li>
                {t.rich('find.shortcut', {
                  shortcut: (
                    <>
                      {ctrlOrCmd} + <kbd>K</kbd>
                    </>
                  ),
                  enter: <kbd>Enter</kbd>,
                })}
              </li>
              <li>{t('find.openButtons')}</li>
            </ul>
            <OpenButton
              name={tTabs('search.label')}
              onClick={() => onNavigate({ kind: 'tab', tab: 'search' })}
            />
          </div>
          <div className="guide-card">
            <strong>{t('header.title')}</strong>
            <ul className="guide-items">
              <li>{t('header.search')}</li>
              <li>{t('header.refresh')}</li>
              <li>{t('header.fullPage')}</li>
              <li>
                {t.rich('header.zoom', {
                  zoomKeys: (
                    <>
                      {ctrlOrCmd} + <kbd>+</kbd> / <kbd>−</kbd>
                    </>
                  ),
                  resetKeys: (
                    <>
                      {ctrlOrCmd} + <kbd>0</kbd>
                    </>
                  ),
                })}
              </li>
            </ul>
          </div>
          <div className="guide-card">
            <strong>{t('limits.title')}</strong>
            <ul className="guide-items">
              <li>{t('limits.pages')}</li>
              <li>{t('limits.csp')}</li>
              <li>{t('limits.data')}</li>
              <li>{t('limits.language')}</li>
            </ul>
          </div>
        </>
      )}

      {section === 'tabs' && (
        <>
          <h3 className="section-title">{t('section.tabs')}</h3>
          {PANEL_TABS.map((tab) => {
            const label = tTabs.dyn(`${tab.key}.label`);
            return (
              <details key={tab.key} className="guide-card">
                <summary>
                  {tab.icon} {label}
                </summary>
                <p className="guide-summary">{tTabs.dyn(`${tab.key}.summary`)}</p>
                <ul className="guide-items">
                  {tTabs.list(`${tab.key}.items`).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {tab.key !== 'guide' && (
                  <OpenButton
                    name={label}
                    onClick={() => onNavigate({ kind: 'tab', tab: tab.key })}
                  />
                )}
              </details>
            );
          })}
        </>
      )}

      {section === 'tools' && (
        <>
          <h3 className="section-title">{t('toolsCount', { count: tools.length })}</h3>
          <p className="hint">{t('toolsHint')}</p>
          <div className="guide-card">
            {tools.map((tool) => {
              const label = tTools.dyn(`${tool.key}.label`);
              return (
                <div key={tool.key} className="guide-setting">
                  <div className="guide-setting-text">
                    <span className="guide-setting-label">
                      {tool.icon} {label}
                    </span>
                    <span className="hint">{tTools.dyn(`${tool.key}.blurb`)}</span>
                  </div>
                  <OpenButton
                    name={label}
                    onClick={() => onNavigate({ kind: 'tool', tool: tool.key })}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}

      {section === 'settings' && (
        <>
          <h3 className="section-title">{t('section.settings')}</h3>
          {SETTINGS_SECTIONS.map((s) => {
            const entries = Object.values(SETTINGS).filter((e) => e.section === s.key);
            return (
              <details key={s.key} className="guide-card">
                <summary>{tSettings.dyn(`section.${s.key}`)}</summary>
                {entries.map((e) => {
                  const label = tSettings.dyn(`${e.id}.label`);
                  return (
                    <div key={e.id} className="guide-setting">
                      <div className="guide-setting-text">
                        <span className="guide-setting-label">{label}</span>
                        <span className="hint">{tSettings.dyn(`${e.id}.hint`)}</span>
                      </div>
                      <OpenButton
                        name={label}
                        onClick={() =>
                          onNavigate({ kind: 'setting', section: e.section, setting: e.id })
                        }
                      />
                    </div>
                  );
                })}
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
