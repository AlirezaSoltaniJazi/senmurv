import { Fragment, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { findTool, matchesToolQuery, TOOLS } from '@/shared/tools';
import type { ToolKey } from '@/shared/tools';
import { useI18n, useT } from '@/sidepanel/i18n';
import { ToolShell } from './tools/ToolShell';
import { A11yTool } from './tools/A11yTool';
import { AssertTool } from './tools/AssertTool';
import { AutoRefreshTool } from './tools/AutoRefreshTool';
import { BulkOpenTool } from './tools/BulkOpenTool';
import { CaseConvertTool } from './tools/CaseConvertTool';
import { ColorTool } from './tools/ColorTool';
import { EncodeDecodeTool } from './tools/EncodeDecodeTool';
import { FontTool } from './tools/FontTool';
import { HardenTool } from './tools/HardenTool';
import { JsonFormatterTool } from './tools/JsonFormatterTool';
import { JwtTool } from './tools/JwtTool';
import { LogicalNamesTool } from './tools/LogicalNamesTool';
import { QueryParamsTool } from './tools/QueryParamsTool';
import { RegionTool } from './tools/RegionTool';
import { ScorecardTool } from './tools/ScorecardTool';
import { MeasureTool } from './tools/MeasureTool';
import { TabOrderTool } from './tools/TabOrderTool';
import { SiteDataTool } from './tools/SiteDataTool';
import { StackTool } from './tools/StackTool';
import { ValidationTool } from './tools/ValidationTool';
import { BypassTool } from './tools/BypassTool';
import { WebApiTool } from './tools/WebApiTool';

interface Props {
  /** The open tool, or null for the launcher. Lifted into App so it survives tab switches. */
  tool: ToolKey | null;
  setTool: (tool: ToolKey | null) => void;
  /** Hand a generated script to the Scripts tab. */
  onSaveScript: (name: string, code: string) => void;
  /** Auto-refresh state (lifted to App so it survives tool switches) + controls. */
  autoRefresh: { tabId: number; seconds: number } | null;
  onStartAutoRefresh: (seconds: number) => void;
  onStopAutoRefresh: () => void;
  /** Pinned tool keys, in pin order — shown as quick-access chips above the list. */
  pinnedTools: ToolKey[];
  onTogglePin: (tool: ToolKey) => void;
  /** How many tools can be pinned to the top of the launcher at once. */
  maxPinnedTools: number;
  /** Cap on tab-order stops the Tab Order tool scans before giving up. */
  tabOrderMaxStops: number;
  /** Seconds the Site data tool's "click again to confirm" window stays armed. */
  siteDataConfirmSeconds: number;
}

/**
 * Launcher ⇄ detail. One tool at a time gets the panel's full height, which the
 * long findings lists (tab order, accessibility) need — a persistent chip row
 * would eat two lines of it at side-panel widths.
 */
export function ToolsTab({
  tool,
  setTool,
  onSaveScript,
  autoRefresh,
  onStartAutoRefresh,
  onStopAutoRefresh,
  pinnedTools,
  onTogglePin,
  maxPinnedTools,
  tabOrderMaxStops,
  siteDataConfirmSeconds,
}: Props): ReactElement {
  const [query, setQuery] = useState('');
  const t = useT('tools');
  const { language } = useI18n();

  // Opening a tool, switching tools, or going back to the launcher should start
  // at the top — the panel otherwise keeps the previous scroll position.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tool]);

  if (tool === null) {
    // Match the translated label/blurb, and the English one too (so "bypass"
    // still finds the tool in a translated panel).
    const shown = TOOLS.filter(
      (tool) =>
        matchesToolQuery(tool, query) ||
        (language !== 'en' &&
          matchesToolQuery(
            { label: t.dyn(`${tool.key}.label`), blurb: t.dyn(`${tool.key}.blurb`) },
            query
          ))
    );
    const atPinCap = pinnedTools.length >= maxPinnedTools;
    return (
      <div className="tab">
        <p className="hint">{t('ui.launcherHint')}</p>

        {pinnedTools.length > 0 && (
          <>
            <h3 className="section-title">{t('ui.pinned')}</h3>
            <div className="chips">
              {pinnedTools.map((key) => {
                const pinnedTool = findTool(key);
                const name = t.dyn(`${key}.label`);
                return (
                  <Fragment key={key}>
                    <button type="button" className="chip" onClick={() => setTool(key)}>
                      {pinnedTool.icon} {name}
                    </button>
                    <button
                      type="button"
                      className="chip danger"
                      title={t('ui.unpin', { name })}
                      aria-label={t('ui.unpin', { name })}
                      onClick={() => onTogglePin(key)}
                    >
                      ✕
                    </button>
                  </Fragment>
                );
              })}
            </div>
          </>
        )}

        <div className="row">
          <input
            className="name-input"
            placeholder={t('ui.searchPlaceholder')}
            aria-label={t('ui.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {shown.length === 0 ? (
          <p className="hint">{t('ui.noMatch')}</p>
        ) : (
          <ul className="tool-list">
            {shown.map((tool) => {
              const pinned = pinnedTools.includes(tool.key);
              const name = t.dyn(`${tool.key}.label`);
              return (
                <li key={tool.key} className="tool-row-wrap">
                  <button type="button" className="tool-row" onClick={() => setTool(tool.key)}>
                    <span className="tool-row-name">
                      {tool.icon} {name}
                    </span>
                    <span className="tool-row-blurb">{t.dyn(`${tool.key}.blurb`)}</span>
                  </button>
                  <button
                    type="button"
                    className={pinned ? 'icon-btn pin-btn pinned' : 'icon-btn pin-btn'}
                    title={
                      pinned
                        ? t('ui.unpin', { name })
                        : atPinCap
                          ? t('ui.pinCap', { max: maxPinnedTools })
                          : t('ui.pin', { name })
                    }
                    aria-label={pinned ? t('ui.unpin', { name }) : t('ui.pin', { name })}
                    aria-pressed={pinned}
                    disabled={!pinned && atPinCap}
                    onClick={() => onTogglePin(tool.key)}
                  >
                    {pinned ? '★' : '☆'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="tab">
      {/* Keyed on the tool so switching remounts the shell: fresh probe state, and
          the outgoing tool's stop-on-unmount effect actually fires. */}
      <ToolShell key={tool} tool={findTool(tool)} onBack={() => setTool(null)}>
        {tool === 'bypass' && <BypassTool onSaveScript={onSaveScript} />}
        {tool === 'sitedata' && <SiteDataTool confirmSeconds={siteDataConfirmSeconds} />}
        {tool === 'measure' && <MeasureTool />}
        {tool === 'color' && <ColorTool />}
        {tool === 'taborder' && <TabOrderTool maxStops={tabOrderMaxStops} />}
        {tool === 'a11y' && <A11yTool />}
        {tool === 'font' && <FontTool />}
        {tool === 'assert' && <AssertTool />}
        {tool === 'stack' && <StackTool />}
        {tool === 'validation' && <ValidationTool />}
        {tool === 'region' && <RegionTool />}
        {tool === 'harden' && <HardenTool />}
        {tool === 'jwt' && <JwtTool />}
        {tool === 'json' && <JsonFormatterTool />}
        {tool === 'case' && <CaseConvertTool />}
        {tool === 'encode' && <EncodeDecodeTool />}
        {tool === 'scorecard' && <ScorecardTool />}
        {tool === 'queryparams' && <QueryParamsTool />}
        {tool === 'logicalnames' && <LogicalNamesTool />}
        {tool === 'webapi' && <WebApiTool />}
        {tool === 'bulkopen' && <BulkOpenTool />}
        {tool === 'autorefresh' && (
          <AutoRefreshTool
            active={autoRefresh}
            onStart={onStartAutoRefresh}
            onStop={onStopAutoRefresh}
          />
        )}
      </ToolShell>
    </div>
  );
}
