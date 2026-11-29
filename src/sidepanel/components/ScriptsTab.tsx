import { Fragment, useEffect, useRef, useState } from 'react';
import type { DragEvent, ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import { decodeBookmarklet } from '@/shared/bookmarklet';
import { isFillScript, parseFillScript } from '@/shared/generators';
import { FLOW_PAGE_KEYS } from '@/shared/page-text';
import {
  buildScriptTree,
  deleteFolder,
  filterScriptTree,
  moveScriptBefore,
  nestScript,
  newFolder,
  ungroupScript,
} from '@/shared/script-io';
import { configForRegion, findRegion, REGIONS } from '@/shared/tools/region';
import {
  fieldToStep,
  isWorkflowScript,
  parseWorkflowScript,
  toAwaitableScript,
  withFlowText,
  withFlowTimings,
} from '@/shared/workflow';
import type { RecorderSeed } from '@/shared/workflow';
import type { Result, SavedScript, ScriptSeed } from '@/shared/types';
import { useRegionPresetLabel } from '@/sidepanel/region-label';
import { useI18n, useT } from '@/sidepanel/i18n';
import { usePageText } from '@/sidepanel/page-text';
import { newId } from '@/utils/id';
import { IconActionButton } from './IconActionButton';

interface Props {
  /** Open a generated fill/flow script in the Recorder tab for customization. */
  onCustomize: (seed: RecorderSeed) => void;
  /** Bumped by the header refresh button to re-pull data from storage. */
  reloadNonce: number;
  /** A script handed over from another tool (e.g. Tools → Bypass), loaded once. */
  seed: ScriptSeed | null;
  onSeedConsumed: () => void;
  /** Current Flow timing settings — applied to a saved flow at run time, since
   *  the values baked in when it was saved may be stale. */
  hudSeconds: number;
  findTimeoutSeconds: number;
}

function customizable(code: string): boolean {
  return isFillScript(code) || isWorkflowScript(code);
}

export function ScriptsTab({
  onCustomize,
  reloadNonce,
  seed,
  onSeedConsumed,
  hudSeconds,
  findTimeoutSeconds,
}: Props): ReactElement {
  const t = useT('scripts');
  const regionLabel = useRegionPresetLabel();
  const tc = useT('common');
  const { dir } = useI18n();
  // A saved flow's HUD / step errors are re-applied in the CURRENT UI language
  // at run time (withFlowText), like its timings.
  const flowText = usePageText(FLOW_PAGE_KEYS);
  const [scripts, setScripts] = useState<SavedScript[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped on each Run and on Stop, so a stale RUN_SCRIPT response (from a run the
  // user has since stopped or superseded) can't clear a newer row's toggle.
  const runTokenRef = useRef(0);
  const [query, setQuery] = useState('');
  // 'none', or a REGIONS id — applied before RUN_SCRIPT and restored after.
  const [regionId, setRegionId] = useState<string>('none');
  // Drag-to-group/reorder: which row is being dragged, which it's over, and whether
  // dropping would nest under it (pointer in the row body) or reorder before it
  // (pointer near the top edge).
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [dropIntent, setDropIntent] = useState<'nest' | 'before'>('nest');
  // Collapsed folders (expanded by default).
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Inline folder rename.
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  // The script whose Run button is currently toggled to Stop. Runs are fire-and-
  // forget (no completion signal), so this clears only on Stop or a new Run.
  const [runningId, setRunningId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<SavedScript[]>>({
        type: MESSAGE_TYPES.GET_SCRIPTS,
      });
      if (!cancelled && res.ok) setScripts(res.value);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  // One-shot seed from Tools → Bypass (loads into the editor, then clears).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!seed) return;
    setEditingId(null);
    setName(seed.name);
    setCode(seed.code);
    setStatus(t('loadedFromTools'));
    onSeedConsumed();
  }, [seed, onSeedConsumed, t]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function resetEditor(): void {
    setEditingId(null);
    setName('');
    setCode('');
    setStatus(null);
    setError(null);
  }

  function editScript(s: SavedScript): void {
    setEditingId(s.id);
    setName(s.name);
    setCode(s.code);
    setStatus(null);
    setError(null);
  }

  function customizeScript(s: SavedScript): void {
    if (isWorkflowScript(s.code)) {
      const steps = parseWorkflowScript(s.code);
      if (steps) {
        onCustomize({ steps, name: s.name });
        return;
      }
    } else if (isFillScript(s.code)) {
      // Legacy fill scripts open as editable Fill steps.
      const fields = parseFillScript(s.code);
      if (fields) {
        onCustomize({ steps: fields.map(fieldToStep), name: s.name });
        return;
      }
    }
    setError(t('notCustomizable', { name: s.name }));
  }

  async function save(): Promise<void> {
    setError(null);
    setStatus(null);
    const trimmedName = name.trim();
    if (!trimmedName || !code.trim()) {
      setError(t('nameAndCodeRequired'));
      return;
    }
    const now = Date.now();
    const existing = scripts.find((s) => s.id === editingId);
    const script: SavedScript = existing
      ? { ...existing, name: trimmedName, code, updatedAt: now }
      : { id: newId('scr_'), name: trimmedName, code, createdAt: now, updatedAt: now };

    const res = await sendRuntimeMessage<Result<SavedScript[]>>({
      type: MESSAGE_TYPES.SAVE_SCRIPT,
      payload: { script },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setScripts(res.value);
    setEditingId(script.id);
    setStatus(t('saved'));
  }

  async function remove(id: string): Promise<void> {
    const res = await sendRuntimeMessage<Result<SavedScript[]>>({
      type: MESSAGE_TYPES.DELETE_SCRIPT,
      payload: { id },
    });
    if (res.ok) {
      setScripts(res.value);
      if (editingId === id) resetEditor();
    }
  }

  async function deleteAll(): Promise<void> {
    if (scripts.length === 0) return;
    if (!window.confirm(t('confirmDeleteAll', { count: scripts.length }))) return;
    const res = await sendRuntimeMessage<Result<SavedScript[]>>({
      type: MESSAGE_TYPES.SET_SCRIPTS,
      payload: { scripts: [] },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setScripts([]);
    resetEditor();
    setStatus(t('deletedAll'));
  }

  async function run(script: SavedScript): Promise<void> {
    setError(null);
    setStatus(null);
    const token = ++runTokenRef.current;
    let regionApplied = false;
    if (regionId !== 'none') {
      const region = findRegion(regionId);
      if (region) {
        const regionRes = await sendRuntimeMessage<Result<void>>({
          type: MESSAGE_TYPES.APPLY_REGION,
          payload: { config: configForRegion(region, true) },
        });
        if (!regionRes.ok) {
          setError(regionRes.error);
          return;
        }
        regionApplied = true;
      }
    }
    setRunningId(script.id); // toggle this row's Run → Stop
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.RUN_SCRIPT,
      payload: {
        code: toAwaitableScript(
          withFlowText(withFlowTimings(script.code, { hudSeconds, findTimeoutSeconds }), flowText)
        ),
      },
    });
    if (regionApplied) {
      await sendRuntimeMessage({ type: MESSAGE_TYPES.RESTORE_REGION });
    }
    // A Flow's response arrives when its steps FINISH (the runner awaits the flow
    // promise); a plain script's arrives when it returns. Either way, the run is
    // over — revert the toggle. Skip a stale result the user already stopped/re-ran.
    if (runTokenRef.current !== token) return;
    setRunningId(null);
    if (res.ok) setStatus(t('ranInPage', { name: script.name }));
    else setError(res.error);
  }

  // A raw JS script can't be interrupted mid-run (a synchronous new Function(code)()
  // blocks the page's thread), so Stop hard-reloads the active tab — which halts
  // anything the script started (timers/intervals) and also stops a running Flow.
  function stopScript(): void {
    runTokenRef.current += 1; // invalidate the in-flight run() (its page is reloading)
    setRunningId(null);
    void browser.tabs
      .query({ active: true, lastFocusedWindow: true })
      .then((tabs) => {
        const id = tabs[0]?.id;
        return typeof id === 'number' ? browser.tabs.reload(id) : undefined;
      })
      .catch(() => undefined);
    setStatus(t('reloadedToStop'));
  }

  function decode(): void {
    if (!code.trim()) {
      setError(t('pasteBookmarkletFirst'));
      return;
    }
    setCode(decodeBookmarklet(code));
    setStatus(t('bookmarkletDecoded'));
  }

  async function formatCode(): Promise<void> {
    if (!code.trim()) return;
    try {
      // Lazy-load js-beautify (~106 KB) only when the user actually formats, so
      // it stays out of the Scripts-tab open payload.
      const { formatJs } = await import('@/shared/format-js');
      setCode(formatJs(code));
      setStatus(t('formatted'));
    } catch (err) {
      setError(t('formatFailed', { error: err instanceof Error ? err.message : String(err) }));
    }
  }

  // ── Drag to group (nest) or reorder ─────────────────────────────────────────
  function onRowDragStart(e: DragEvent, id: string): void {
    setDragId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id); // Firefox requires data
  }
  function onRowDragOver(e: DragEvent, id: string): void {
    if (dragId === null) return;
    e.preventDefault(); // allow the drop
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const intent: 'nest' | 'before' = e.clientY < rect.top + rect.height * 0.35 ? 'before' : 'nest';
    if (overId !== id || dropIntent !== intent) {
      setOverId(id);
      setDropIntent(intent);
    }
  }
  function endDrag(): void {
    setDragId(null);
    setOverId(null);
  }
  /** Optimistically apply `next`, persist it, and roll back if the write fails. */
  async function persistScripts(next: SavedScript[], msg: string): Promise<void> {
    const prev = scripts;
    if (next === prev) return;
    setScripts(next);
    const res = await sendRuntimeMessage<Result<SavedScript[]>>({
      type: MESSAGE_TYPES.SET_SCRIPTS,
      payload: { scripts: next },
    });
    if (res.ok) {
      setScripts(res.value);
      setStatus(msg);
    } else {
      setScripts(prev);
      setError(res.error);
    }
  }
  async function onRowDrop(e: DragEvent, id: string): Promise<void> {
    e.preventDefault();
    const from = dragId;
    const intent = dropIntent;
    endDrag();
    if (from === null || from === id) return;
    const next =
      intent === 'nest' ? nestScript(scripts, from, id) : moveScriptBefore(scripts, from, id);
    await persistScripts(next, intent === 'nest' ? t('grouped') : t('reordered'));
  }
  function toggleCollapse(id: string): void {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ── Folders ─────────────────────────────────────────────────────────────────
  async function createFolder(): Promise<void> {
    const folder = newFolder(t('newFolderName'), Date.now());
    await persistScripts([...scripts, folder], t('folderCreated'));
    setRenamingId(folder.id); // open it for renaming straight away
    setRenameValue(folder.name);
  }
  function startRename(folder: SavedScript): void {
    setRenamingId(folder.id);
    setRenameValue(folder.name);
  }
  async function saveRename(id: string): Promise<void> {
    const name = renameValue.trim();
    setRenamingId(null);
    if (!name) return;
    await persistScripts(
      scripts.map((s) => (s.id === id ? { ...s, name, updatedAt: Date.now() } : s)),
      t('folderRenamed')
    );
  }
  async function removeFolder(id: string): Promise<void> {
    const folder = scripts.find((s) => s.id === id);
    const count = scripts.filter((s) => s.parentId === id).length;
    const folderName = folder?.name ?? '';
    const msg =
      count > 0
        ? t('confirmDeleteFolderWithScripts', { name: folderName, count })
        : t('confirmDeleteFolder', { name: folderName });
    if (!window.confirm(msg)) return;
    await persistScripts(deleteFolder(scripts, id), t('folderDeleted'));
    setCollapsed((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  /** Row className string; `canNest` gates the nest-drop highlight. */
  function rowClass(id: string, extra: string, canNest: boolean): string {
    return (
      'script-row' +
      extra +
      (dragId === id ? ' dragging' : '') +
      (canNest && overId === id && dragId !== id && dropIntent === 'nest'
        ? ' drag-nest-over'
        : '') +
      (overId === id && dragId !== id && dropIntent === 'before' ? ' drag-over' : '')
    );
  }
  function handle(id: string, label: string): ReactElement {
    return (
      <span
        className="drag-handle"
        draggable
        onDragStart={(e) => onRowDragStart(e, id)}
        onDragEnd={endDrag}
        title={label}
        aria-label={label}
      >
        ⠿
      </span>
    );
  }

  /** A folder header row: caret, 📁, name (rename inline), child count, actions. */
  function renderFolder(folder: SavedScript, childCount: number): ReactElement {
    const isCollapsed = collapsed.has(folder.id);
    return (
      <li
        key={folder.id}
        data-script-id={folder.id}
        className={rowClass(folder.id, ' folder-row', true)}
        onDragOver={(e) => onRowDragOver(e, folder.id)}
        onDrop={(e) => void onRowDrop(e, folder.id)}
      >
        {handle(folder.id, t('dragFolder'))}
        {childCount > 0 ? (
          <button
            type="button"
            className="tree-caret"
            onClick={() => toggleCollapse(folder.id)}
            aria-label={isCollapsed ? t('expandFolder') : t('collapseFolder')}
          >
            {isCollapsed ? (dir === 'rtl' ? '◂' : '▸') : '▾'}
          </button>
        ) : (
          <span className="tree-caret-spacer" aria-hidden="true" />
        )}
        <span className="folder-icon" aria-hidden="true">
          📁
        </span>
        {renamingId === folder.id ? (
          <input
            className="name-input folder-rename"
            dir="auto"
            autoFocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={() => void saveRename(folder.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void saveRename(folder.id);
              else if (e.key === 'Escape') setRenamingId(null);
            }}
          />
        ) : (
          <span className="script-name folder-name">
            <bdi dir="auto">{folder.name}</bdi>
            <span className="dim"> ({childCount})</span>
          </span>
        )}
        <span className="script-actions">
          <button
            type="button"
            title={t('renameFolder')}
            aria-label={t('renameFolder')}
            onClick={() => startRename(folder)}
          >
            <span className="ico" aria-hidden="true">
              ✎
            </span>
            <span className="lbl">{tc('rename')}</span>
          </button>
          <button
            type="button"
            className="danger"
            title={t('deleteFolder')}
            aria-label={t('deleteFolder')}
            onClick={() => void removeFolder(folder.id)}
          >
            <span className="ico" aria-hidden="true">
              ✕
            </span>
            <span className="lbl">{tc('delete')}</span>
          </button>
        </span>
      </li>
    );
  }

  /** A script row (top-level or inside a folder). */
  function renderScript(s: SavedScript, isChild: boolean): ReactElement {
    return (
      <li
        key={s.id}
        data-script-id={s.id}
        className={rowClass(s.id, isChild ? ' script-child' : '', isChild)}
        onDragOver={(e) => onRowDragOver(e, s.id)}
        onDrop={(e) => void onRowDrop(e, s.id)}
      >
        {handle(s.id, isChild ? t('dragChild') : t('dragTopLevel'))}
        {/* Top-level scripts get the caret-column spacer to align under a folder;
            children are already indented, so they skip it (no wasted lead-in gap). */}
        {!isChild && <span className="tree-caret-spacer" aria-hidden="true" />}
        <span className="script-name" dir="auto">
          {s.name}
        </span>
        <span className="script-actions">
          {isChild && (
            <button
              type="button"
              title={t('ungroupTitle')}
              aria-label={t('ungroup')}
              onClick={() =>
                void persistScripts(ungroupScript(scripts, s.id), t('movedToTopLevel'))
              }
            >
              ↥
            </button>
          )}
          {runningId === s.id ? (
            <button
              type="button"
              className="danger"
              title={t('stopTitle')}
              aria-label={tc('stop')}
              onClick={() => stopScript()}
            >
              <span className="ico ico-stop" aria-hidden="true" />
              <span className="lbl">{tc('stop')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              title={tc('run')}
              aria-label={tc('run')}
              onClick={() => void run(s)}
            >
              <span className="ico ico-play" aria-hidden="true" />
              <span className="lbl">{tc('run')}</span>
            </button>
          )}
          <button
            type="button"
            title={tc('edit')}
            aria-label={tc('edit')}
            onClick={() => editScript(s)}
          >
            <span className="ico" aria-hidden="true">
              ✎
            </span>
            <span className="lbl">{tc('edit')}</span>
          </button>
          {customizable(s.code) && (
            <button
              type="button"
              title={t('customizeTitle')}
              aria-label={t('customize')}
              onClick={() => customizeScript(s)}
            >
              <span className="ico" aria-hidden="true">
                ⚙
              </span>
              <span className="lbl">{t('customize')}</span>
            </button>
          )}
          <button
            type="button"
            className="danger"
            title={tc('delete')}
            aria-label={tc('delete')}
            onClick={() => void remove(s.id)}
          >
            <span className="ico" aria-hidden="true">
              ✕
            </span>
            <span className="lbl">{tc('delete')}</span>
          </button>
        </span>
      </li>
    );
  }

  const shown = filterScriptTree(buildScriptTree(scripts), query);

  return (
    <div className="tab">
      <div className="row">
        <IconActionButton
          icon="+"
          label={t('newFolder')}
          className="primary"
          onClick={() => void createFolder()}
        />
        <IconActionButton
          icon="✕"
          label={t('deleteAll')}
          className="danger"
          disabled={scripts.length === 0}
          onClick={() => void deleteAll()}
        />
        <label className="field-label" htmlFor="scripts-region">
          {t('runInRegion')}
        </label>
        <select
          id="scripts-region"
          value={regionId}
          onChange={(e) => setRegionId(e.target.value)}
          title={t('runInRegionTitle')}
        >
          <option value="none">{tc('none')}</option>
          {REGIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {regionLabel(r)}
            </option>
          ))}
        </select>
      </div>

      <div className="row">
        <input
          className="name-input"
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <ul className="script-list">
        {scripts.length === 0 && <li className="hint">{t('empty')}</li>}
        {scripts.length > 0 && shown.length === 0 && <li className="hint">{t('noMatch')}</li>}
        {shown.map((g) => (
          <Fragment key={g.parent.id}>
            {g.parent.isFolder
              ? renderFolder(g.parent, g.children.length)
              : renderScript(g.parent, false)}
            {g.parent.isFolder &&
              !collapsed.has(g.parent.id) &&
              g.children.map((c) => renderScript(c, true))}
          </Fragment>
        ))}
      </ul>

      <h3 className="section-title">{editingId ? t('editScript') : t('newScript')}</h3>
      <input
        className="name-input"
        placeholder={t('namePlaceholder')}
        dir="auto"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <textarea
        className="code-input"
        spellCheck={false}
        placeholder={t('codePlaceholder', { button: t('decodeBookmarklet') })}
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <div className="row">
        <button type="button" className="primary" onClick={() => void save()}>
          {tc('save')}
        </button>
        <button type="button" onClick={resetEditor}>
          {t('new')}
        </button>
        <button type="button" onClick={() => void formatCode()}>
          {t('format')}
        </button>
        <button type="button" onClick={decode}>
          {t('decodeBookmarklet')}
        </button>
        <button type="button" className="danger" title={t('stopReloadTitle')} onClick={stopScript}>
          {t('stopReload')}
        </button>
      </div>

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
