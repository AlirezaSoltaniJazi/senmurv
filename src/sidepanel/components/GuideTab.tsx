import { useState } from 'react';
import type { ReactElement } from 'react';
import { PANEL_TABS } from '@/shared/panel-tabs';
import type { SearchTarget } from '@/shared/search';
import { SETTINGS, SETTINGS_SECTIONS } from '@/shared/settings-index';
import { TOOLS } from '@/shared/tools';

interface Props {
  /** Open what a guide entry describes (switch tab / open tool / focus setting). */
  onNavigate: (target: SearchTarget) => void;
}

type GuideSection = 'start' | 'tabs' | 'tools' | 'settings';

const SECTIONS: { key: GuideSection; label: string }[] = [
  { key: 'start', label: 'Getting started' },
  { key: 'tabs', label: 'Tabs' },
  { key: 'tools', label: 'Tools' },
  { key: 'settings', label: 'Settings' },
];

function OpenButton({ label, onClick }: { label: string; onClick: () => void }): ReactElement {
  return (
    <button type="button" className="guide-open" onClick={onClick} aria-label={`Open ${label}`}>
      Open →
    </button>
  );
}

/**
 * What every tab, tool and setting does. Rendered from the same registries as
 * the nav, Tools launcher and Settings tab, so it can't fall out of date.
 */
export function GuideTab({ onNavigate }: Props): ReactElement {
  const [section, setSection] = useState<GuideSection>('start');
  const tools = TOOLS.filter((t) => t.isReady);

  return (
    <div className="tab">
      <div className="chips">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            className={section === s.key ? 'chip active' : 'chip'}
            onClick={() => setSection(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === 'start' && (
        <>
          <h3 className="section-title">Getting started</h3>
          <p className="guide-summary">
            Senmurv is a QA toolkit that lives in the browser side panel, so it stays open while you
            work on the page. Pick a tab along the top; tabs that act on the page work on the tab
            that is active in this window.
          </p>
          <div className="guide-card">
            <strong>Find anything fast</strong>
            <ul className="guide-items">
              <li>
                <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> or the 🔍 header button opens Search —
                type a tab, tool or setting (e.g. “bypass”) and press <kbd>Enter</kbd>.
              </li>
              <li>Every entry in this guide has an Open → button that takes you there.</li>
            </ul>
            <OpenButton label="Search" onClick={() => onNavigate({ kind: 'tab', tab: 'search' })} />
          </div>
          <div className="guide-card">
            <strong>Header buttons and shortcuts</strong>
            <ul className="guide-items">
              <li>🔍 Search — jump to any tab, tool or setting.</li>
              <li>↻ Refresh — re-read saved data (useful with several panels open).</li>
              <li>⛶ Open in a full page — the whole toolkit in a browser tab.</li>
              <li>
                <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>+</kbd> / <kbd>−</kbd> zooms the panel,{' '}
                <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>0</kbd> resets it.
              </li>
            </ul>
          </div>
          <div className="guide-card">
            <strong>Limits worth knowing</strong>
            <ul className="guide-items">
              <li>
                Page features can’t run on browser pages (chrome://, about:, the extension stores)
                and can’t reach inside cross-origin iframes.
              </li>
              <li>
                Scripts and flows run under the page’s own security policy, so a site that blocks
                eval will block them too — the same as a bookmarklet.
              </li>
              <li>Your data stays in this browser; use Export/Import to move or back it up.</li>
            </ul>
          </div>
        </>
      )}

      {section === 'tabs' && (
        <>
          <h3 className="section-title">Tabs</h3>
          {PANEL_TABS.map((t) => (
            <details key={t.key} className="guide-card">
              <summary>
                {t.icon} {t.label}
              </summary>
              <p className="guide-summary">{t.summary}</p>
              <ul className="guide-items">
                {t.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {t.key !== 'guide' && (
                <OpenButton
                  label={t.label}
                  onClick={() => onNavigate({ kind: 'tab', tab: t.key })}
                />
              )}
            </details>
          ))}
        </>
      )}

      {section === 'tools' && (
        <>
          <h3 className="section-title">Tools ({tools.length})</h3>
          <p className="hint">
            Open them from the Tools tab. Each one states its own limits under its title.
          </p>
          <div className="guide-card">
            {tools.map((t) => (
              <div key={t.key} className="guide-setting">
                <div className="guide-setting-text">
                  <span className="guide-setting-label">
                    {t.icon} {t.label}
                  </span>
                  <span className="hint">{t.blurb}</span>
                </div>
                <OpenButton
                  label={t.label}
                  onClick={() => onNavigate({ kind: 'tool', tool: t.key })}
                />
              </div>
            ))}
          </div>
        </>
      )}

      {section === 'settings' && (
        <>
          <h3 className="section-title">Settings</h3>
          {SETTINGS_SECTIONS.map((s) => {
            const entries = Object.values(SETTINGS).filter((e) => e.section === s.key);
            return (
              <details key={s.key} className="guide-card">
                <summary>{s.label}</summary>
                {entries.map((e) => (
                  <div key={e.id} className="guide-setting">
                    <div className="guide-setting-text">
                      <span className="guide-setting-label">{e.label}</span>
                      <span className="hint">{e.hint}</span>
                    </div>
                    <OpenButton
                      label={e.label}
                      onClick={() =>
                        onNavigate({ kind: 'setting', section: e.section, setting: e.id })
                      }
                    />
                  </div>
                ))}
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
