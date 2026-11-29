import type { Runtime } from 'webextension-polyfill';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { loadCatalog } from '@/shared/i18n/catalog';
import type { Catalog } from '@/shared/i18n/catalog';
import { DEFAULT_UI_LANGUAGE } from '@/shared/i18n/languages';
import type { UiLanguage } from '@/shared/i18n/languages';
import { sendRuntimeMessage } from '@/shared/messages';
import type { Prefs, Result } from '@/shared/types';
import { App } from './App';
import { I18nProvider } from './I18nProvider';
import './styles.css';

// Long-lived port so the service worker can detect when this panel closes and
// tear down any in-page mode (Tool / pick / record) still running on the tab it
// was driving. Chrome does NOT run React effect cleanups on panel close, so this
// port — opened at document scope, NOT inside a React effect (which also dodges
// StrictMode's double-invoke) — is the reliable "panel closed" signal.
//
// The heartbeat stays under the 30s service-worker idle threshold so the worker
// never sleeps while the panel is open; that way its onDisconnect means the
// panel actually closed, not that an idle worker was recycled mid-session.
const HEARTBEAT_MS = 25_000;

function connectLifecyclePort(): void {
  let port: Runtime.Port;
  try {
    port = browser.runtime.connect({ name: 'panel' });
  } catch {
    // Extension context invalidated (reloaded / updated) — nothing to keep alive.
    return;
  }
  const heartbeat = setInterval(() => {
    try {
      port.postMessage({ t: 'hb' });
    } catch {
      // Port is gone; the onDisconnect handler re-establishes it.
    }
  }, HEARTBEAT_MS);
  port.onDisconnect.addListener(() => {
    clearInterval(heartbeat);
    // A genuine panel close destroys this whole document, so this never runs
    // then. It only fires on a rare worker recycle — reconnect so a later close
    // is still detected (and the new port wakes the worker).
    connectLifecyclePort();
  });
}

connectLifecyclePort();

/**
 * The saved UI language, resolved BEFORE the first render (and its catalog
 * pre-warmed) so a Persian/Arabic user never sees an English, left-to-right
 * flash. Any failure falls back to English.
 */
async function savedLanguage(): Promise<{ language: UiLanguage; catalog: Catalog }> {
  try {
    const res = await sendRuntimeMessage<Result<Prefs>>({ type: MESSAGE_TYPES.GET_PREFS });
    const language = res.ok ? (res.value.language ?? DEFAULT_UI_LANGUAGE) : DEFAULT_UI_LANGUAGE;
    return { language, catalog: await loadCatalog(language) };
  } catch {
    return { language: DEFAULT_UI_LANGUAGE, catalog: await loadCatalog(DEFAULT_UI_LANGUAGE) };
  }
}

const container = document.getElementById('root');
if (container) {
  void savedLanguage().then(({ language, catalog }) => {
    createRoot(container).render(
      <StrictMode>
        <I18nProvider initialLanguage={language} initialCatalog={catalog}>
          <App />
        </I18nProvider>
      </StrictMode>
    );
  });
}
