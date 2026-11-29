import type { Message } from '@/shared/i18n/format';
import type { UiLanguage } from '@/shared/i18n/languages';
import enCommon from '@/locales/en/common.json';
import enTabs from '@/locales/en/tabs.json';
import enTools from '@/locales/en/tools.json';
import enSettings from '@/locales/en/settings.json';
import enGuide from '@/locales/en/guide.json';
import enSearch from '@/locales/en/search.json';
import enData from '@/locales/en/data.json';
import enLocator from '@/locales/en/locator.json';
import enRecorder from '@/locales/en/recorder.json';
import enScripts from '@/locales/en/scripts.json';
import enAccounts from '@/locales/en/accounts.json';
import enCookies from '@/locales/en/cookies.json';
import enStorage from '@/locales/en/storage.json';
import enProfiles from '@/locales/en/profiles.json';
import enTrack from '@/locales/en/track.json';
import enTasks from '@/locales/en/tasks.json';
import enNotes from '@/locales/en/notes.json';
import enDataio from '@/locales/en/dataio.json';
import enToolA11y from '@/locales/en/tool-a11y.json';
import enToolAssert from '@/locales/en/tool-assert.json';
import enToolAutorefresh from '@/locales/en/tool-autorefresh.json';
import enToolBulkopen from '@/locales/en/tool-bulkopen.json';
import enToolBypass from '@/locales/en/tool-bypass.json';
import enToolCase from '@/locales/en/tool-case.json';
import enToolColor from '@/locales/en/tool-color.json';
import enToolEncode from '@/locales/en/tool-encode.json';
import enToolFont from '@/locales/en/tool-font.json';
import enToolHarden from '@/locales/en/tool-harden.json';
import enToolJson from '@/locales/en/tool-json.json';
import enToolJwt from '@/locales/en/tool-jwt.json';
import enToolLogicalnames from '@/locales/en/tool-logicalnames.json';
import enToolMeasure from '@/locales/en/tool-measure.json';
import enToolQueryparams from '@/locales/en/tool-queryparams.json';
import enToolRegion from '@/locales/en/tool-region.json';
import enToolScorecard from '@/locales/en/tool-scorecard.json';
import enToolSitedata from '@/locales/en/tool-sitedata.json';
import enToolStack from '@/locales/en/tool-stack.json';
import enToolTaborder from '@/locales/en/tool-taborder.json';
import enToolValidation from '@/locales/en/tool-validation.json';
import enToolWebapi from '@/locales/en/tool-webapi.json';
import enErrors from '@/locales/en/errors.json';
import enErrorsImport from '@/locales/en/errors-import.json';
import enPage from '@/locales/en/page.json';

/**
 * The English catalogs — the source of truth for every key, statically bundled
 * so the panel always has a complete fallback. One JSON file per namespace
 * under src/locales/<lang>/; see src/locales/README.md for the conventions.
 */
export const EN_CATALOG = {
  common: enCommon,
  tabs: enTabs,
  tools: enTools,
  settings: enSettings,
  guide: enGuide,
  search: enSearch,
  data: enData,
  locator: enLocator,
  recorder: enRecorder,
  scripts: enScripts,
  accounts: enAccounts,
  cookies: enCookies,
  storage: enStorage,
  profiles: enProfiles,
  track: enTrack,
  tasks: enTasks,
  notes: enNotes,
  dataio: enDataio,
  'tool-a11y': enToolA11y,
  'tool-assert': enToolAssert,
  'tool-autorefresh': enToolAutorefresh,
  'tool-bulkopen': enToolBulkopen,
  'tool-bypass': enToolBypass,
  'tool-case': enToolCase,
  'tool-color': enToolColor,
  'tool-encode': enToolEncode,
  'tool-font': enToolFont,
  'tool-harden': enToolHarden,
  'tool-json': enToolJson,
  'tool-jwt': enToolJwt,
  'tool-logicalnames': enToolLogicalnames,
  'tool-measure': enToolMeasure,
  'tool-queryparams': enToolQueryparams,
  'tool-region': enToolRegion,
  'tool-scorecard': enToolScorecard,
  'tool-sitedata': enToolSitedata,
  'tool-stack': enToolStack,
  'tool-taborder': enToolTaborder,
  'tool-validation': enToolValidation,
  'tool-webapi': enToolWebapi,
  errors: enErrors,
  'errors-import': enErrorsImport,
  page: enPage,
} as const;

export type Namespace = keyof typeof EN_CATALOG;

/** The keys a namespace defines in English — `t()` only accepts these. */
export type MessageKey<N extends Namespace> = keyof (typeof EN_CATALOG)[N] & string;

/** A loaded language: any subset of namespaces/keys (missing ones fall back to English). */
export type Catalog = Partial<Record<Namespace, Readonly<Record<string, Message>>>>;

export const NAMESPACES = Object.keys(EN_CATALOG) as Namespace[];

/** English as a plain catalog (the typed EN_CATALOG widened for lookups). */
export const EN_AS_CATALOG = EN_CATALOG as unknown as Catalog;

// Every catalog file, code-split per file and loaded only when its language is picked.
const LOADERS = import.meta.glob<Readonly<Record<string, Message>>>('/src/locales/*/*.json', {
  import: 'default',
});

/**
 * Load every namespace for `language`. English resolves to the bundled
 * catalog; other languages load their JSON chunks in parallel. A missing or
 * unreadable file just leaves that namespace on the English fallback.
 */
export async function loadCatalog(language: UiLanguage): Promise<Catalog> {
  if (language === 'en') return EN_AS_CATALOG;
  const entries = await Promise.all(
    NAMESPACES.map(async (ns) => {
      const load = LOADERS[`/src/locales/${language}/${ns}.json`];
      if (!load) return [ns, undefined] as const;
      try {
        return [ns, await load()] as const;
      } catch {
        return [ns, undefined] as const;
      }
    })
  );
  const catalog: Catalog = {};
  for (const [ns, messages] of entries) if (messages) catalog[ns] = messages;
  return catalog;
}

/** Look a key up in `catalog`, falling back to English, then to the key itself. */
export function lookupMessage(catalog: Catalog, ns: Namespace, key: string): Message {
  return catalog[ns]?.[key] ?? EN_AS_CATALOG[ns]?.[key] ?? key;
}
