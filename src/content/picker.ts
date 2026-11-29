import type { Runtime } from 'webextension-polyfill';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { detectField } from '@/shared/field-detect';
import { buildLocatorSet } from '@/shared/locators';
import { isRuntimeMessage } from '@/shared/messages';
import type {
  LocatorKind,
  LocatorSet,
  MatchResult,
  MeasureMode,
  PageMode,
  PageText,
  Result,
  ToolMode,
} from '@/shared/types';
import { runAccountLoginFill } from './account-login';
import { contextAlive, notify } from './context';
import {
  clearOverlay,
  destroyOverlay,
  disableHitTestOverride,
  drawBoxes,
  enableHitTestOverride,
  flashOverlay,
  targetAt,
} from './overlay';
import { scrollToMatch, startMatch, stopMatch } from './match-highlight';
import { applyPageText, failPage, failureOf } from './page-text';
import { rafThrottle } from './raf-throttle';
import type { RafThrottled } from './raf-throttle';
import { isRecording, startRecording, stopRecording } from './recorder';

// The page-side router. Idle until the side panel asks for a mode, then it owns
// exactly one in-page mode at a time (see `enterMode`) and reports back.
//
// The heavier Tools-tab modes live in ./tools, pulled in by a dynamic import on
// first use so they never parse on ordinary page loads.

declare global {
  interface Window {
    /** Set once per isolated world so a re-injection cannot register a 2nd listener. */
    __senmurvPickerLoaded?: boolean;
  }
}

// ---------------------------------------------------------------------------
// Lazy Tools chunk
// ---------------------------------------------------------------------------

let toolsModule: Promise<typeof import('./tools')> | null = null;
// Set the instant the import above settles — a synchronous escape hatch for
// stopCurrentMode (see its tool-mode branch) so tearing down the OUTGOING
// tool mode doesn't have to go back through a .then(), which would queue as
// a microtask that only runs AFTER the calling enterMode/enterToolMode has
// already finished starting the NEXT mode. That ordering bug was real: the
// new mode's listeners/overlay were created first, then the old mode's
// stop() (including destroyOverlay()) ran a tick later and rippped out what
// the new mode had just built — on every single Tools-tab switch.
let resolvedTools: typeof import('./tools') | null = null;

/**
 * Load (once) the Tools in-page modes. CRXJS lifts this dynamic import into
 * `web_accessible_resources` automatically — never hardcode the chunk name,
 * every filename is content-hashed.
 */
function loadTools(): Promise<typeof import('./tools')> {
  toolsModule ??= import('./tools').then((mod) => {
    resolvedTools = mod;
    return mod;
  });
  return toolsModule;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Run `fn` against the lazily-loaded Tools module and wrap it in a `Result`, so
 * a chunk-load failure or a throw inside a tool reaches the panel as a message
 * rather than an unanswered request.
 */
async function withTools<T>(fn: (tools: typeof import('./tools')) => T): Promise<Result<T>> {
  try {
    return { ok: true, value: fn(await loadTools()) };
  } catch (err) {
    // A tool that reports a coded failure (PageFailureError) keeps its code, so
    // the panel can show it in the UI language.
    return failureOf(err) ?? { ok: false, error: errorText(err) };
  }
}

// ---------------------------------------------------------------------------
// Mode arbiter
// ---------------------------------------------------------------------------

/**
 * Exactly one mode runs at a time. Every transition goes through `enterMode`,
 * which stops the outgoing mode before starting the incoming one — replacing
 * the pairwise guards that could not scale past two modes, and giving the
 * page cursor a single owner (two owners interleaving strand a crosshair).
 */
let pageMode: PageMode = 'idle';
let previousCursor = '';
let cursorApplied = false;

const MODE_CURSOR: Partial<Record<PageMode, string>> = {
  'pick-locator': 'crosshair',
  'pick-fields': 'crosshair',
  measure: 'crosshair',
  color: 'crosshair',
  font: 'crosshair',
  assert: 'crosshair',
  stack: 'crosshair',
  validation: 'crosshair',
};

function applyCursor(mode: PageMode): void {
  const cursor = MODE_CURSOR[mode];
  if (cursor === undefined) return;
  if (!cursorApplied) {
    previousCursor = document.documentElement.style.cursor;
    cursorApplied = true;
  }
  document.documentElement.style.cursor = cursor;
}

function restoreCursor(): void {
  if (!cursorApplied) return;
  document.documentElement.style.cursor = previousCursor;
  previousCursor = '';
  cursorApplied = false;
}

/**
 * Every Tools mode, as a Record keyed on `ToolMode` — so adding a member to that
 * union and forgetting it HERE is a typecheck error, not a silent teardown leak.
 * (It was exactly that: a mode missing from this list still started, but
 * `stopCurrentMode` never reached it, leaving its overlay on the page.)
 */
const TOOL_MODES: Record<ToolMode, true> = {
  measure: true,
  color: true,
  font: true,
  taborder: true,
  assert: true,
  stack: true,
  validation: true,
  logicalnames: true,
};

function isToolMode(mode: PageMode): mode is ToolMode {
  return Object.prototype.hasOwnProperty.call(TOOL_MODES, mode);
}

/** Tear down whatever is running. Safe to call when already idle. */
function stopCurrentMode(): void {
  const outgoing = pageMode;
  pageMode = 'idle';
  if (outgoing === 'pick-locator' || outgoing === 'pick-fields') {
    stopPickListeners();
  } else if (outgoing === 'record') {
    stopRecording();
  } else if (outgoing === 'match') {
    stopMatch();
  } else if (isToolMode(outgoing)) {
    // pageMode only ever becomes a ToolMode inside enterToolMode, AFTER its
    // `await loadTools()` — so resolvedTools is guaranteed non-null here.
    // Calling it directly (not via loadTools().then(...)) makes this
    // teardown synchronous, so it always finishes before the caller
    // (enterMode/enterToolMode) goes on to start the next mode.
    resolvedTools?.stopMode(outgoing);
  }
  restoreCursor();
}

/** Switch to `next`, stopping the current mode first. Synchronous modes only. */
function enterMode(next: PageMode): void {
  if (pageMode === next) return;
  stopCurrentMode();
  if (next === 'idle') return;
  pageMode = next;
  applyCursor(next);
  if (next === 'pick-locator' || next === 'pick-fields') {
    startPickListeners();
  } else if (next === 'record') {
    startRecording();
  }
}

/**
 * Switch to a Tools mode, which needs the lazy chunk first. Re-callable while
 * already in the mode so the panel can re-configure it (e.g. change the Measure
 * sub-mode) — the mode's own start() is idempotent.
 */
async function enterToolMode(
  next: PageMode,
  measureMode?: MeasureMode,
  text?: PageText
): Promise<Result<void>> {
  try {
    const tools = await loadTools();
    applyPageText(text);
    if (pageMode !== next) {
      stopCurrentMode();
      pageMode = next;
      applyCursor(next);
    }
    tools.startMode(next, measureMode);
    return { ok: true, value: undefined };
  } catch (err) {
    pageMode = 'idle';
    restoreCursor();
    return failPage('error.toolsLoad', { detail: errorText(err) });
  }
}

/**
 * Enter (or refresh) the locator-match highlight mode. Re-callable while already
 * in it so the panel can update the drawing live as the query changes; an
 * invalid selector leaves the mode idle and reports why.
 */
function enterMatchMode(
  query: string,
  kind: LocatorKind,
  maxHighlight: number
): Result<MatchResult> {
  if (pageMode !== 'match') {
    stopCurrentMode();
    pageMode = 'match';
  }
  const res = startMatch(query, kind, maxHighlight);
  if (!res.ok) pageMode = 'idle';
  return res;
}

// ---------------------------------------------------------------------------
// Element picking (locator + field modes)
// ---------------------------------------------------------------------------

function describe(el: Element): string {
  const id = el.getAttribute('id');
  return `${el.tagName.toLowerCase()}${id ? `#${id}` : ''}`;
}

function highlight(el: Element): void {
  const rect = el.getBoundingClientRect();
  drawBoxes([
    {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      label: describe(el),
    },
  ]);
}

/** Terminal-message teardown: an invalidated extension context means stop everything. */
function bail(): void {
  enterMode('idle');
  destroyOverlay();
}

const INTERACTIVE_TAGS = new Set([
  'a',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'option',
]);
const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'checkbox',
  'radio',
  'tab',
  'menuitem',
  'switch',
  'textbox',
  'combobox',
  'option',
]);
const TEST_ATTR_PREFIXES = ['data-testid', 'data-test', 'data-cy', 'data-qa'];

/** Does `el` carry anything a QA engineer would actually want to locate on? */
function isMeaningful(el: Element): boolean {
  if (INTERACTIVE_TAGS.has(el.tagName.toLowerCase())) return true;
  const role = el.getAttribute('role');
  if (role !== null && INTERACTIVE_ROLES.has(role)) return true;
  if (el.id !== '' || el.getAttribute('name') !== null || el.getAttribute('aria-label') !== null) {
    return true;
  }
  if (
    TEST_ATTR_PREFIXES.some((prefix) => el.getAttributeNames().some((n) => n.startsWith(prefix)))
  ) {
    return true;
  }
  return (el.textContent ?? '').trim() !== '';
}

/**
 * Climb from a hit-tested element to the nearest ancestor worth locating on,
 * when the exact pixel under the pointer landed on a purely decorative
 * pass-through node that carries no text and no identifying attribute of its
 * own — a Material ripple/touch-target/focus-indicator `<span>` is the
 * concrete case (see `enableHitTestOverride`'s doc comment): even once
 * hit-testing can reach it at all, it's a bare sibling `<span>` of the real
 * `<button data-testid="…">`, not a wrapper around it, so nothing about
 * `buildLocatorSet` or a DOM-tree search from the hit element would find the
 * testid without this climb. Bounded to a few levels so a genuinely
 * meaningful but unlabelled leaf (e.g. an icon-only element with real
 * sibling text elsewhere in a big container) doesn't climb arbitrarily far.
 */
function resolvePickable(el: Element): Element {
  if (isMeaningful(el)) return el;
  let cur = el.parentElement;
  for (let depth = 0; cur !== null && depth < 5; depth += 1) {
    if (isMeaningful(cur)) return cur;
    cur = cur.parentElement;
  }
  return el;
}

/** The element the user meant to pick at this point — see `resolvePickable`. */
function pickTarget(x: number, y: number): Element | null {
  const el = targetAt(x, y);
  return el ? resolvePickable(el) : null;
}

function onMouseMove(e: MouseEvent): void {
  const el = pickTarget(e.clientX, e.clientY);
  if (el) highlight(el);
}

/**
 * The pick gesture itself. Runs on `pointerdown`, not `click` or even
 * `mousedown`: a native disabled form control (`<button disabled>`,
 * `<input disabled>`, …) never dispatches `mousedown`/`mouseup`/`click` at all
 * — Chrome suppresses all three outright — but it still dispatches
 * `pointerdown`/`pointerup` (verified empirically against real Chrome via the
 * runInChrome skill; do not trust doc-comment claims about this without
 * re-verifying, it's easy to get backwards). Triggering on `pointerdown` is
 * what makes a disabled element pickable; `suppressClick` (below) stops the
 * real `click` that still follows on pointerup from reaching the page for an
 * ENABLED element.
 */
function onPickerPointerDown(e: PointerEvent): void {
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  const el = pickTarget(e.clientX, e.clientY);

  if (pageMode === 'pick-fields') {
    // Continuous: report each clicked field and stay active for the next.
    if (el) {
      notify(
        { type: MESSAGE_TYPES.FIELD_PICKED, payload: { field: detectField(el, document) } },
        bail
      );
      flashOverlay();
    }
    return;
  }

  enterMode('idle');
  destroyOverlay();
  if (el) {
    notify({ type: MESSAGE_TYPES.ELEMENT_PICKED, payload: buildLocatorSet(el, document) }, bail);
  } else {
    notify({ type: MESSAGE_TYPES.PICK_CANCELLED }, bail);
  }
}

/**
 * The `click` that follows `pointerdown`+`pointerup` on the same ENABLED
 * element still fires even though `onPickerPointerDown` already handled (and
 * prevented-default on) the pointerdown — `preventDefault()`/
 * `stopPropagation()` on one event type don't suppress a later,
 * independently-dispatched one. Swallow it too, or an enabled element's own
 * click handler (e.g. an actual form submit) would fire while the user is
 * just trying to pick it. (A disabled element never reaches this listener at
 * all — it never dispatches `click` in the first place.)
 */
function suppressClick(e: MouseEvent): void {
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  enterMode('idle');
  destroyOverlay();
  notify({ type: MESSAGE_TYPES.PICK_CANCELLED }, bail);
}

let pickHover: RafThrottled | null = null;

function startPickListeners(): void {
  // Only element/field picking forces every element hit-testable — see
  // `enableHitTestOverride`'s doc comment. Other overlay-consuming modes
  // (Assertions, Recorder, …) deliberately observe the page's REAL
  // interactive behavior and must not have it overridden.
  enableHitTestOverride();
  pickHover = rafThrottle(onMouseMove);
  document.addEventListener('mousemove', pickHover.handler, true);
  document.addEventListener('pointerdown', onPickerPointerDown, true);
  document.addEventListener('click', suppressClick, true);
  document.addEventListener('keydown', onKeyDown, true);
}

function stopPickListeners(): void {
  if (pickHover) {
    document.removeEventListener('mousemove', pickHover.handler, true);
    pickHover.cancel();
    pickHover = null;
  }
  document.removeEventListener('pointerdown', onPickerPointerDown, true);
  document.removeEventListener('click', suppressClick, true);
  document.removeEventListener('keydown', onKeyDown, true);
  disableHitTestOverride();
  destroyOverlay();
}

// ---------------------------------------------------------------------------
// Highlight-an-element (driven from a side-panel findings list)
// ---------------------------------------------------------------------------

function highlightSelector(selector: string | null): Result<void> {
  if (selector === null) {
    clearOverlay();
    return { ok: true, value: undefined };
  }
  try {
    const el = document.querySelector(selector);
    if (!el) return failPage('error.noElementForSelector');
    // 'instant' overrides a page-wide `scroll-behavior: smooth`, which would
    // otherwise leave us drawing the box at the pre-scroll position.
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const rect = el.getBoundingClientRect();
    drawBoxes([
      {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        variant: 'outline',
        tone: 'warn',
      },
    ]);
    return { ok: true, value: undefined };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

/**
 * Resolve a fragile selector to its FIRST match and return that element's
 * ranked locators (the hardened replacement) plus the total match count. The
 * Selector Hardener scores the input string itself in the panel; this supplies
 * the robust rewrite, which only the live DOM + `buildLocatorSet` can produce.
 */
function resolveSelector(
  query: string,
  kind: LocatorKind
): Result<{ set: LocatorSet; count: number }> {
  try {
    let el: Node | null;
    let count: number;
    if (kind === 'xpath') {
      const snapshot = document.evaluate(query, document, null, 7, null);
      count = snapshot.snapshotLength;
      el = count > 0 ? snapshot.snapshotItem(0) : null;
    } else {
      const list = document.querySelectorAll(query);
      count = list.length;
      el = list[0] ?? null;
    }
    if (!(el instanceof Element)) {
      return failPage('error.noElementOnPage');
    }
    return { ok: true, value: { set: buildLocatorSet(el, document), count } };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

// ---------------------------------------------------------------------------
// Message router
// ---------------------------------------------------------------------------

function register(): void {
  // See the matching comment in service-worker.ts: the polyfill's
  // OnMessageListener union can't express "true when responding
  // asynchronously, otherwise undefined", so this is cast rather than forced
  // into a shape that doesn't match the listener's actual behavior.
  browser.runtime.onMessage.addListener(((message: unknown, _sender, sendResponse) => {
    if (!isRuntimeMessage(message)) return undefined;

    switch (message.type) {
      case MESSAGE_TYPES.START_PICK:
        if (!isRecording()) enterMode('pick-locator');
        return undefined;

      case MESSAGE_TYPES.START_PICK_FIELDS:
        if (!isRecording()) enterMode('pick-fields');
        return undefined;

      case MESSAGE_TYPES.CANCEL_PICK:
        if (pageMode === 'pick-locator' || pageMode === 'pick-fields') enterMode('idle');
        return undefined;

      // Picking and recording stay mutually exclusive, as they were before the
      // arbiter: whichever is already running wins. Switching *within* the pick
      // modes is now handled correctly, which is what the arbiter changed.
      case MESSAGE_TYPES.START_RECORD:
        if (pageMode !== 'pick-locator' && pageMode !== 'pick-fields') {
          applyPageText(message.payload?.text);
          enterMode('record');
        }
        return undefined;

      case MESSAGE_TYPES.STOP_RECORD:
        if (pageMode === 'record') enterMode('idle');
        return undefined;

      // Forces the lazy Tools chunk to load and answers once it has, so the
      // panel can tell "page unreachable" from "chunk failed to load".
      case MESSAGE_TYPES.TOOL_PING:
        loadTools()
          .then(() => sendResponse({ ok: true, value: { ready: true } }))
          .catch((err) => sendResponse(failPage('error.toolsLoad', { detail: errorText(err) })));
        return true;

      case MESSAGE_TYPES.START_TOOL_MODE:
        void enterToolMode(
          message.payload.mode,
          message.payload.measureMode,
          message.payload.text
        ).then(sendResponse);
        return true;

      case MESSAGE_TYPES.STOP_TOOL_MODE: {
        const { mode } = message.payload;
        if (mode === 'all' || pageMode === mode) enterMode('idle');
        // A11y is request/response, not an arbiter mode, so enterMode('idle')
        // does not reach its retained scan elements. On a full teardown release
        // them too — but only if the Tools chunk is already loaded (`toolsModule`
        // set); never force it in just to reset.
        if (mode === 'all' && toolsModule) void loadTools().then((t) => t.resetA11y());
        sendResponse({ ok: true, value: undefined });
        return true;
      }

      case MESSAGE_TYPES.HIGHLIGHT_ELEMENT:
        sendResponse(highlightSelector(message.payload.selector));
        return true;

      case MESSAGE_TYPES.HIGHLIGHT_MATCHES: {
        const { query, kind, maxHighlight } = message.payload;
        sendResponse(enterMatchMode(query, kind, maxHighlight));
        return true;
      }

      case MESSAGE_TYPES.SCROLL_TO_MATCH:
        sendResponse(scrollToMatch(message.payload.index));
        return true;

      case MESSAGE_TYPES.RESOLVE_SELECTOR: {
        const { query, kind } = message.payload;
        sendResponse(resolveSelector(query, kind));
        return true;
      }

      case MESSAGE_TYPES.ACCOUNT_LOGIN_FILL:
        void runAccountLoginFill(message.payload).then(sendResponse);
        return true;

      case MESSAGE_TYPES.BYPASS_PAGE: {
        const { options, shouldWatch } = message.payload;
        void withTools((tools) => tools.bypassPage(options, shouldWatch)).then(sendResponse);
        return true;
      }

      case MESSAGE_TYPES.RESTORE_PAGE:
        void withTools((tools) => tools.restorePage()).then(sendResponse);
        return true;

      case MESSAGE_TYPES.GET_BYPASS_STATE:
        void withTools((tools) => tools.bypassState()).then(sendResponse);
        return true;

      case MESSAGE_TYPES.SCAN_TAB_ORDER:
        applyPageText(message.payload.text);
        void withTools((tools) => tools.scanTabOrder(message.payload.maxStops)).then(sendResponse);
        return true;

      case MESSAGE_TYPES.DRAW_LOGICAL_NAMES: {
        // The names were read in the MAIN world by the worker; we only resolve
        // them to elements and label them.
        const { records, maxNames } = message.payload;
        void withTools((tools) => tools.drawLogicalNames(records, maxNames)).then(sendResponse);
        return true;
      }

      case MESSAGE_TYPES.RUN_A11Y_SCAN: {
        const { levels } = message.payload;
        void withTools((tools) => tools.runA11yScan(levels)).then(sendResponse);
        return true;
      }

      case MESSAGE_TYPES.GET_STOP_LOCATORS: {
        const { source, index } = message.payload;
        void withTools((tools) =>
          source === 'a11y' ? tools.a11yLocators(index) : tools.stopLocators(index)
        ).then(sendResponse);
        return true;
      }

      default:
        // Everything else is addressed to the side panel or the worker.
        return undefined;
    }
  }) as Runtime.OnMessageListenerCallback);

  // Defense in depth for the panel-close teardown (whose primary path is the
  // worker's port.onDisconnect): a bfcache eviction or SPA soft-navigation can
  // otherwise leave a mode's listeners and the crosshair cursor stranded. On a
  // hard navigation this world is discarded anyway, so tearing down here is free.
  window.addEventListener('pagehide', bail);
}

// A tab that existed before the extension loaded gets the script injected on
// demand, and that can happen more than once — register only for the first.
if (!window.__senmurvPickerLoaded && contextAlive()) {
  window.__senmurvPickerLoaded = true;
  register();
}
