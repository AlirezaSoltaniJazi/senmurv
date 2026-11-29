import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import type { ImportedAccount } from '@/shared/data-io';
import type {
  AccountDraft,
  AccountLocator,
  AccountLocatorSeed,
  AccountStepDelay,
  Checklist,
  ClearTypeId,
  CookieEdit,
  DetectedField,
  BypassOptions,
  BypassReport,
  LocatorKind,
  LocatorSet,
  LogicalNameRecord,
  MeasureMode,
  Note,
  PageMode,
  PageText,
  Prefs,
  RegionConfig,
  SavedScript,
  StorageArea,
  TimeEntry,
  ToolMode,
  ToolPickData,
  ToolStreamData,
  ValueProfile,
  WcagLevel,
} from '@/shared/types';
import type { QueryParamSet } from '@/shared/tools/query-params';
import type { Scorecard, ScorecardTemplate } from '@/shared/tools/scorecard';
import { isCodedFailure } from '@/shared/errors';
import type { RecordedStep } from '@/shared/workflow';

/**
 * All runtime messages, as a discriminated union keyed on `type`.
 * Adding a message: add the string to MESSAGE_TYPES, then a variant here,
 * then handle it in the service worker.
 */
export type RuntimeMessage =
  | { type: typeof MESSAGE_TYPES.START_PICK }
  | { type: typeof MESSAGE_TYPES.START_PICK_FIELDS }
  | { type: typeof MESSAGE_TYPES.CANCEL_PICK }
  | { type: typeof MESSAGE_TYPES.ELEMENT_PICKED; payload: LocatorSet }
  | { type: typeof MESSAGE_TYPES.FIELD_PICKED; payload: { field: DetectedField } }
  | { type: typeof MESSAGE_TYPES.PICK_CANCELLED }
  // `text` (optional) carries the translated recording badge + its direction.
  | { type: typeof MESSAGE_TYPES.START_RECORD; payload?: { text?: PageText } }
  | { type: typeof MESSAGE_TYPES.STOP_RECORD }
  | { type: typeof MESSAGE_TYPES.ACTION_RECORDED; payload: { step: RecordedStep } }
  | { type: typeof MESSAGE_TYPES.RUN_SCRIPT; payload: { code: string } }
  | { type: typeof MESSAGE_TYPES.STOP_SCRIPT }
  | { type: typeof MESSAGE_TYPES.GET_SCRIPTS }
  | { type: typeof MESSAGE_TYPES.SAVE_SCRIPT; payload: { script: SavedScript } }
  | { type: typeof MESSAGE_TYPES.SET_SCRIPTS; payload: { scripts: SavedScript[] } }
  | { type: typeof MESSAGE_TYPES.DELETE_SCRIPT; payload: { id: string } }
  | { type: typeof MESSAGE_TYPES.TEST_LOCATOR; payload: { query: string; kind: LocatorKind } }
  | { type: typeof MESSAGE_TYPES.GET_TASKS }
  | { type: typeof MESSAGE_TYPES.SAVE_TASK; payload: { entry: TimeEntry } }
  | { type: typeof MESSAGE_TYPES.DELETE_TASK; payload: { id: string } }
  | { type: typeof MESSAGE_TYPES.CLEAR_TASKS }
  | { type: typeof MESSAGE_TYPES.RENAME_TAG; payload: { from: string; to: string } }
  | { type: typeof MESSAGE_TYPES.DELETE_TAG; payload: { tag: string } }
  | { type: typeof MESSAGE_TYPES.GET_CHECKLISTS }
  | { type: typeof MESSAGE_TYPES.SAVE_CHECKLIST; payload: { checklist: Checklist } }
  | { type: typeof MESSAGE_TYPES.SET_CHECKLISTS; payload: { checklists: Checklist[] } }
  | { type: typeof MESSAGE_TYPES.DELETE_CHECKLIST; payload: { id: string } }
  | { type: typeof MESSAGE_TYPES.GET_NOTES }
  | { type: typeof MESSAGE_TYPES.SAVE_NOTE; payload: { note: Note } }
  | { type: typeof MESSAGE_TYPES.SET_NOTES; payload: { notes: Note[] } }
  | { type: typeof MESSAGE_TYPES.DELETE_NOTE; payload: { id: string } }
  | { type: typeof MESSAGE_TYPES.GET_PREFS }
  | { type: typeof MESSAGE_TYPES.SAVE_PREFS; payload: { prefs: Prefs } }
  // Tools tab transport. TOOL_PING forces the lazy in-page tools chunk to load
  // and answers once it has, so the panel can tell "page unreachable" apart
  // from "chunk failed to load" before a tool ever runs.
  | { type: typeof MESSAGE_TYPES.TOOL_PING }
  | {
      type: typeof MESSAGE_TYPES.START_TOOL_MODE;
      // measureMode carries the Measure sub-mode; other tool modes ignore it.
      // `text` (optional) is the translated words the mode draws on the page.
      payload: { mode: ToolMode; measureMode?: MeasureMode; text?: PageText };
    }
  | { type: typeof MESSAGE_TYPES.STOP_TOOL_MODE; payload: { mode: PageMode | 'all' } }
  // tab → panel pushes: a live reading while dragging/hovering, and a committed
  // reading on click. Both fall through the SW to the panel, like ELEMENT_PICKED.
  | { type: typeof MESSAGE_TYPES.TOOL_STREAM; payload: ToolStreamData }
  | { type: typeof MESSAGE_TYPES.TOOL_PICKED; payload: ToolPickData }
  // Tab order + Accessibility (all askTab). SCAN/RUN compute + retain elements;
  // the panel fetches a row's locators lazily (source picks which tool owns them).
  // maxStops is the resolved tabOrderMaxStops pref, sent by the panel so the
  // content script never needs its own storage read.
  | { type: typeof MESSAGE_TYPES.SCAN_TAB_ORDER; payload: { maxStops: number; text?: PageText } }
  | { type: typeof MESSAGE_TYPES.RUN_A11Y_SCAN; payload: { levels: WcagLevel[] } }
  | {
      type: typeof MESSAGE_TYPES.GET_STOP_LOCATORS;
      payload: { source: 'taborder' | 'a11y'; index: number };
    }
  // A null selector clears the highlight — without it a highlight can never be
  // removed, which is the trap this signature exists to avoid.
  | { type: typeof MESSAGE_TYPES.HIGHLIGHT_ELEMENT; payload: { selector: string | null } }
  // Locator tab: highlight every match of a CSS/XPath (returns the count), and
  // scroll the Nth match into view. HIGHLIGHT_MATCHES enters PageMode 'match';
  // STOP_TOOL_MODE { mode: 'match' } tears it down. maxHighlight is the resolved
  // matchHighlightMax pref, sent by the panel.
  | {
      type: typeof MESSAGE_TYPES.HIGHLIGHT_MATCHES;
      payload: { query: string; kind: LocatorKind; maxHighlight: number };
    }
  | { type: typeof MESSAGE_TYPES.SCROLL_TO_MATCH; payload: { index: number } }
  // Selector Hardener: resolve a selector's first match → its ranked locators + count.
  | { type: typeof MESSAGE_TYPES.RESOLVE_SELECTOR; payload: { query: string; kind: LocatorKind } }
  // Bypass. BYPASS_XRM is worker-local — the Xrm client API only
  // exists in the page's own realm, so it needs a MAIN-world injection.
  | {
      type: typeof MESSAGE_TYPES.BYPASS_PAGE;
      payload: { options: BypassOptions; shouldWatch: boolean };
    }
  | { type: typeof MESSAGE_TYPES.RESTORE_PAGE }
  | { type: typeof MESSAGE_TYPES.GET_BYPASS_STATE }
  | { type: typeof MESSAGE_TYPES.BYPASS_XRM }
  | { type: typeof MESSAGE_TYPES.BYPASS_STATE_CHANGED; payload: { report: BypassReport } }
  // Web API URL — worker-local like BYPASS_XRM: resolves the current Dynamics
  // record into its Dataverse Web API URL (God Mode's "Open record in Web API").
  | { type: typeof MESSAGE_TYPES.GET_XRM_WEB_API_URL }
  // Site data. Both are worker-local: the worker injects into the page rather
  // than routing through the content script, so no new permission is needed.
  | { type: typeof MESSAGE_TYPES.PROBE_SITE_STORAGE }
  | {
      type: typeof MESSAGE_TYPES.CLEAR_SITE_DATA;
      payload: { types: ClearTypeId[]; shouldReload: boolean };
    }
  // Logical names. SHOW is worker-local (a MAIN-world read of the Xrm API, which
  // only exists in the page's realm — again a real func, never a code string);
  // the worker then relays DRAW to the content script, which owns the overlay.
  // Clearing goes through the standard STOP_TOOL_MODE.
  | { type: typeof MESSAGE_TYPES.SHOW_LOGICAL_NAMES }
  | {
      type: typeof MESSAGE_TYPES.DRAW_LOGICAL_NAMES;
      // maxNames is the resolved logicalNamesMax pref, filled in by the worker
      // (which already reads prefs for the MAIN-world read's own cap).
      payload: { records: LogicalNameRecord[]; maxNames: number };
    }
  // Region emulator. Worker-local like BYPASS_XRM: the shim is a MAIN-world
  // executeScript that passes a real func (not a code string), so it does not
  // widen the sanctioned runner exception.
  | { type: typeof MESSAGE_TYPES.APPLY_REGION; payload: { config: RegionConfig } }
  | { type: typeof MESSAGE_TYPES.RESTORE_REGION }
  | { type: typeof MESSAGE_TYPES.GET_REGION_STATE }
  // Web storage (Storage tab). Worker-local, injected into the ISOLATED world —
  // a content script's localStorage IS the page origin's, so no new permission.
  | { type: typeof MESSAGE_TYPES.READ_WEB_STORAGE }
  | {
      type: typeof MESSAGE_TYPES.WRITE_WEB_STORAGE;
      payload: { area: StorageArea; key: string; value: string };
    }
  | { type: typeof MESSAGE_TYPES.REMOVE_WEB_STORAGE; payload: { area: StorageArea; key: string } }
  | { type: typeof MESSAGE_TYPES.CLEAR_WEB_STORAGE; payload: { area: StorageArea } }
  // Cookies tab — browser.cookies against the active tab's URL ("cookies" permission).
  | { type: typeof MESSAGE_TYPES.LIST_COOKIES }
  | { type: typeof MESSAGE_TYPES.SET_COOKIE; payload: { cookie: CookieEdit } }
  | { type: typeof MESSAGE_TYPES.REMOVE_COOKIE; payload: { name: string; path: string } }
  | { type: typeof MESSAGE_TYPES.CLEAR_COOKIES }
  // Value profiles (shared by both tabs)
  | { type: typeof MESSAGE_TYPES.GET_PROFILES }
  | { type: typeof MESSAGE_TYPES.SAVE_PROFILE; payload: { profile: ValueProfile } }
  | { type: typeof MESSAGE_TYPES.SET_PROFILES; payload: { profiles: ValueProfile[] } }
  | { type: typeof MESSAGE_TYPES.DELETE_PROFILE; payload: { id: string } }
  // Query param sets (Query params tool)
  | { type: typeof MESSAGE_TYPES.GET_QUERY_PARAM_SETS }
  | { type: typeof MESSAGE_TYPES.SAVE_QUERY_PARAM_SET; payload: { set: QueryParamSet } }
  | { type: typeof MESSAGE_TYPES.SET_QUERY_PARAM_SETS; payload: { sets: QueryParamSet[] } }
  | { type: typeof MESSAGE_TYPES.DELETE_QUERY_PARAM_SET; payload: { id: string } }
  // Accounts tab — saved logins + PIN-locked encryption (shared/crypto.ts).
  // The panel never receives plaintext, and never sends it except at the
  // exact instant of setting/changing a password or unlocking.
  | { type: typeof MESSAGE_TYPES.GET_ACCOUNTS }
  | { type: typeof MESSAGE_TYPES.SAVE_ACCOUNT; payload: { account: AccountDraft } }
  | { type: typeof MESSAGE_TYPES.DELETE_ACCOUNT; payload: { id: string } }
  | { type: typeof MESSAGE_TYPES.DUPLICATE_ACCOUNT; payload: { id: string } }
  | { type: typeof MESSAGE_TYPES.RENAME_GROUP; payload: { from: string; to: string } }
  | { type: typeof MESSAGE_TYPES.MOVE_ACCOUNT_TO_GROUP; payload: { id: string; group: string } }
  | {
      type: typeof MESSAGE_TYPES.MOVE_ACCOUNT_BEFORE;
      payload: { movingId: string; targetId: string };
    }
  | { type: typeof MESSAGE_TYPES.GET_ACCOUNTS_GROUP_ORDER }
  | {
      type: typeof MESSAGE_TYPES.MOVE_ACCOUNTS_GROUP_BEFORE;
      payload: { movingName: string; targetName: string };
    }
  | {
      type: typeof MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS;
      payload: { groups: string[]; seed: AccountLocatorSeed };
    }
  | {
      type: typeof MESSAGE_TYPES.APPLY_LOCATOR_TO_ACCOUNT;
      payload: { id: string; seed: AccountLocatorSeed };
    }
  | { type: typeof MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE }
  | { type: typeof MESSAGE_TYPES.SAVE_DEFAULT_PASSWORD; payload: { password: string } }
  | { type: typeof MESSAGE_TYPES.CLEAR_DEFAULT_PASSWORD }
  | { type: typeof MESSAGE_TYPES.GET_DEFAULT_OTP_STATE }
  | { type: typeof MESSAGE_TYPES.SAVE_DEFAULT_OTP; payload: { otp: string } }
  | { type: typeof MESSAGE_TYPES.CLEAR_DEFAULT_OTP }
  | { type: typeof MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE }
  | {
      type: typeof MESSAGE_TYPES.SET_ACCOUNTS_PIN;
      payload: { pin: string; sessionMinutes: number };
    }
  | { type: typeof MESSAGE_TYPES.UNLOCK_ACCOUNTS; payload: { pin: string } }
  | {
      type: typeof MESSAGE_TYPES.CHANGE_ACCOUNTS_PIN;
      payload: { currentPin: string; newPin: string };
    }
  | { type: typeof MESSAGE_TYPES.SET_ACCOUNTS_SESSION_MINUTES; payload: { minutes: number } }
  | { type: typeof MESSAGE_TYPES.LOCK_ACCOUNTS }
  | { type: typeof MESSAGE_TYPES.RUN_ACCOUNT_LOGIN; payload: { id: string } }
  | {
      type: typeof MESSAGE_TYPES.ACCOUNT_LOGIN_FILL;
      payload: {
        username: string;
        // Decrypted by the service worker moments earlier; valid only for
        // this one message, never persisted, logged, or sent anywhere else.
        password: string;
        usernameField: AccountLocator;
        passwordField: AccountLocator;
        loginButton: AccountLocator;
        timeoutMs: number;
        // Present only when the account has OTP configured — filled/clicked
        // after the login button, in that order.
        otpField?: AccountLocator;
        otp?: string;
        confirmOtpButton?: AccountLocator;
        // Per-step pauses in the fill sequence, in addition to the caller's
        // own pre-fill delay (already applied before this message is sent).
        stepDelays?: AccountStepDelay[];
      };
    }
  | { type: typeof MESSAGE_TYPES.EXPORT_ACCOUNTS; payload: { pin: string; ids?: string[] } }
  | {
      type: typeof MESSAGE_TYPES.IMPORT_ACCOUNTS;
      payload: { accounts: ImportedAccount[]; defaultPassword?: string };
    }
  // Scorecard tool — same shape as Query param sets above.
  | { type: typeof MESSAGE_TYPES.GET_SCORECARDS }
  | { type: typeof MESSAGE_TYPES.SAVE_SCORECARD; payload: { scorecard: Scorecard } }
  | { type: typeof MESSAGE_TYPES.DELETE_SCORECARD; payload: { id: string } }
  // Scorecard templates — same shape again.
  | { type: typeof MESSAGE_TYPES.GET_SCORECARD_TEMPLATES }
  | {
      type: typeof MESSAGE_TYPES.SAVE_SCORECARD_TEMPLATE;
      payload: { template: ScorecardTemplate };
    }
  | { type: typeof MESSAGE_TYPES.DELETE_SCORECARD_TEMPLATE; payload: { id: string } };

const MESSAGE_TYPE_VALUES = new Set<string>(Object.values(MESSAGE_TYPES));

/** Type guard: is this an object with a known message `type`? */
export function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false;
  }
  const type = (value as { type: unknown }).type;
  return typeof type === 'string' && MESSAGE_TYPE_VALUES.has(type);
}

/** Send a typed message to the extension (service worker / other extension pages). */
export async function sendRuntimeMessage<T = unknown>(message: RuntimeMessage): Promise<T> {
  return localizeResult(await browser.runtime.sendMessage(message)) as T;
}

/**
 * Turns a coded failure (`code` = `<namespace>:<key>`, see shared/errors.ts)
 * into text in the UI language. Registered by the side panel's I18nProvider;
 * unset (service worker, content scripts, tests) → errors stay English.
 */
export type ErrorLocalizer = (
  code: string,
  vars: Readonly<Record<string, string | number>> | undefined,
  english: string
) => string;

let errorLocalizer: ErrorLocalizer | null = null;

export function setErrorLocalizer(localizer: ErrorLocalizer | null): void {
  errorLocalizer = localizer;
}

/**
 * Replace a coded failure's `error` with its translation, in one place, so
 * every `setError(res.error)` in the panel shows the UI language without each
 * call site knowing about i18n. Anything else passes through untouched.
 */
export function localizeResult<T>(response: T): T {
  if (!errorLocalizer || !isCodedFailure(response)) return response;
  return { ...response, error: errorLocalizer(response.code, response.vars, response.error) };
}

/** Send a typed message to a specific tab's content script. */
export async function sendTabMessage<T = unknown>(
  tabId: number,
  message: RuntimeMessage
): Promise<T> {
  return localizeResult(await browser.tabs.sendMessage(tabId, message)) as T;
}
