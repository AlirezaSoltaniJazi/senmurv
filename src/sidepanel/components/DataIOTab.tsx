import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { DEFAULT_GROUP_NAME, groupAccounts } from '@/shared/accounts';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import {
  applyChecklistImport,
  applyNoteImport,
  applyProfileImport,
  applyQueryParamSetImport,
  checklistImportConflicts,
  noteImportConflicts,
  parseAccountsImport,
  parseChecklistsImport,
  parseNotesImport,
  parseProfilesImport,
  parseQueryParamSetsImport,
  profileImportConflicts,
  queryParamSetImportConflicts,
  serializeAccountsExport,
  serializeChecklists,
  serializeNotes,
  serializeProfiles,
  serializeQueryParamSets,
} from '@/shared/data-io';
import type {
  ImportedAccount,
  ImportedChecklist,
  ImportedNote,
  ImportedProfile,
  ImportedQueryParamSet,
} from '@/shared/data-io';
import {
  applyScriptImport,
  buildScriptTree,
  importConflicts,
  parseScriptsImport,
  serializeScripts,
} from '@/shared/script-io';
import type { ImportedScript, ImportMode } from '@/shared/script-io';
import type {
  Account,
  AccountsLockState,
  Checklist,
  Note,
  ProfileTarget,
  Result,
  SavedScript,
  ValueProfile,
} from '@/shared/types';
import type { QueryParamSet } from '@/shared/tools/query-params';
import type { MessageKey } from '@/shared/i18n/catalog';
import { useErrorText, useT } from '@/sidepanel/i18n';

interface Props {
  /** Bumped by the header refresh button to re-pull data from storage. */
  reloadNonce: number;
}

type Kind = 'scripts' | 'profiles' | 'queryParams' | 'notes' | 'checklists' | 'accounts';

const KINDS: { key: Kind; label: MessageKey<'dataio'> }[] = [
  { key: 'scripts', label: 'kind.scripts' },
  { key: 'profiles', label: 'kind.profiles' },
  { key: 'queryParams', label: 'kind.queryParams' },
  { key: 'notes', label: 'kind.notes' },
  { key: 'checklists', label: 'kind.checklists' },
  { key: 'accounts', label: 'kind.accounts' },
];

/** Catalog key for the store a value profile drives (shown next to its name). */
const PROFILE_TARGET_KEYS: Record<ProfileTarget, MessageKey<'dataio'>> = {
  cookie: 'target.cookie',
  local: 'target.local',
  session: 'target.session',
};

/** A staged import, tagged with the kind it was parsed as (so a kind switch can't mix them up). */
type PendingImport =
  | { kind: 'scripts'; items: ImportedScript[] }
  | { kind: 'profiles'; items: ImportedProfile[] }
  | { kind: 'queryParams'; items: ImportedQueryParamSet[] }
  | { kind: 'notes'; items: ImportedNote[] }
  | { kind: 'checklists'; items: ImportedChecklist[] }
  | { kind: 'accounts'; items: ImportedAccount[]; defaultPassword?: string };

type FileInputEvent = ChangeEvent<HTMLInputElement>;

/** One row in the staged-import panel. */
interface PendingRow {
  key: string;
  label: string;
  conflict: boolean;
}

/** One row in an export checkbox list (id to select + the readable label). */
interface ExportRow {
  id: string;
  label: string;
}

function download(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function DataIOTab({ reloadNonce }: Props): ReactElement {
  const t = useT('dataio');
  const tc = useT('common');
  const errorText = useErrorText();
  const [kind, setKind] = useState<Kind>('scripts');
  const [scripts, setScripts] = useState<SavedScript[]>([]);
  const [profiles, setProfiles] = useState<ValueProfile[]>([]);
  const [sets, setSets] = useState<QueryParamSet[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [checklists, setChecklists] = useState<Checklist[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLockState, setAccountsLockState] = useState<AccountsLockState | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [pendingSel, setPendingSel] = useState<boolean[]>([]);
  const [importMode, setImportMode] = useState<ImportMode>('overwrite');
  // Accounts export re-requires the PIN — a small inline confirm form rather
  // than an immediate download, unlike every other kind's one-click export.
  const [showExportPin, setShowExportPin] = useState(false);
  const [exportPin, setExportPin] = useState('');
  // Off by default even when the import file carries one — overwriting the
  // shared default password (used by every "use default password" account)
  // should be an opt-in the user notices, not a silent side effect.
  const [importDefaultPassword, setImportDefaultPassword] = useState(false);

  // Load the active kind's full list on mount and whenever it (or reloadNonce)
  // changes. Only the active kind is fetched — the other four lists are pulled
  // lazily, the first time their chip is selected.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      switch (kind) {
        case 'scripts': {
          const res = await sendRuntimeMessage<Result<SavedScript[]>>({
            type: MESSAGE_TYPES.GET_SCRIPTS,
          });
          if (!cancelled && res.ok) setScripts(res.value);
          return;
        }
        case 'profiles': {
          const res = await sendRuntimeMessage<Result<ValueProfile[]>>({
            type: MESSAGE_TYPES.GET_PROFILES,
          });
          if (!cancelled && res.ok) setProfiles(res.value);
          return;
        }
        case 'queryParams': {
          const res = await sendRuntimeMessage<Result<QueryParamSet[]>>({
            type: MESSAGE_TYPES.GET_QUERY_PARAM_SETS,
          });
          if (!cancelled && res.ok) setSets(res.value);
          return;
        }
        case 'notes': {
          const res = await sendRuntimeMessage<Result<Note[]>>({ type: MESSAGE_TYPES.GET_NOTES });
          if (!cancelled && res.ok) setNotes(res.value);
          return;
        }
        case 'checklists': {
          const res = await sendRuntimeMessage<Result<Checklist[]>>({
            type: MESSAGE_TYPES.GET_CHECKLISTS,
          });
          if (!cancelled && res.ok) setChecklists(res.value);
          return;
        }
        case 'accounts': {
          const [accountsRes, lockRes] = await Promise.all([
            sendRuntimeMessage<Result<Account[]>>({ type: MESSAGE_TYPES.GET_ACCOUNTS }),
            sendRuntimeMessage<Result<AccountsLockState>>({
              type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE,
            }),
          ]);
          if (cancelled) return;
          if (accountsRes.ok) setAccounts(accountsRes.value);
          if (lockRes.ok) setAccountsLockState(lockRes.value);
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, reloadNonce]);

  // Export selections and any staged import belong to whichever kind was
  // showing when they were made — switching kind starts both over.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setSelected(new Set());
    setPending(null);
    setPendingSel([]);
    setStatus(null);
    setError(null);
    setShowExportPin(false);
    setExportPin('');
    setImportDefaultPassword(false);
  }, [kind]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function toggleSelect(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** A folder's checkbox cascades to all its children (both selecting and deselecting). */
  function toggleSelectFolder(folderId: string, childIds: string[]): void {
    setSelected((prev) => {
      const next = new Set(prev);
      const willSelect = !next.has(folderId);
      if (willSelect) {
        next.add(folderId);
        for (const id of childIds) next.add(id);
      } else {
        next.delete(folderId);
        for (const id of childIds) next.delete(id);
      }
      return next;
    });
  }

  /** An Accounts group's checkbox cascades to every account in it — unlike
   *  toggleSelectFolder, there's no real "group" entity with its own id to
   *  track, so the checkbox's own state is just "are all its accounts
   *  currently selected", not a persisted id of its own. */
  function toggleSelectGroup(ids: string[]): void {
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      if (allSelected) {
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) next.add(id);
      }
      return next;
    });
  }

  // ── Export ──────────────────────────────────────────────────────────────────

  function exportScripts(): void {
    setError(null);
    // Checking a folder auto-includes its children even if they weren't
    // individually checked, so a grouping can't be silently split on export.
    const chosen =
      selected.size > 0
        ? scripts.filter(
            (s) => selected.has(s.id) || (s.parentId !== undefined && selected.has(s.parentId))
          )
        : scripts;
    download(serializeScripts(chosen), 'senmurv-scripts.json');
    setStatus(t('exported.scripts', { count: chosen.length }));
  }

  function exportProfiles(): void {
    setError(null);
    const chosen = selected.size > 0 ? profiles.filter((p) => selected.has(p.id)) : profiles;
    download(serializeProfiles(chosen), 'senmurv-profiles.json');
    setStatus(t('exported.profiles', { count: chosen.length }));
  }

  function exportQueryParamSets(): void {
    setError(null);
    const chosen = selected.size > 0 ? sets.filter((s) => selected.has(s.id)) : sets;
    download(serializeQueryParamSets(chosen), 'senmurv-query-params.json');
    setStatus(t('exported.queryParams', { count: chosen.length }));
  }

  function exportNotes(): void {
    setError(null);
    const chosen = selected.size > 0 ? notes.filter((n) => selected.has(n.id)) : notes;
    download(serializeNotes(chosen), 'senmurv-notes.json');
    setStatus(t('exported.notes', { count: chosen.length }));
  }

  function exportChecklists(): void {
    setError(null);
    const chosen = selected.size > 0 ? checklists.filter((c) => selected.has(c.id)) : checklists;
    download(serializeChecklists(chosen), 'senmurv-checklists.json');
    setStatus(t('exported.checklists', { count: chosen.length }));
  }

  function exportCurrent(): void {
    switch (kind) {
      case 'scripts':
        exportScripts();
        return;
      case 'profiles':
        exportProfiles();
        return;
      case 'queryParams':
        exportQueryParamSets();
        return;
      case 'notes':
        exportNotes();
        return;
      case 'checklists':
        exportChecklists();
        return;
      case 'accounts':
        // Handled by handleExportClick instead — exporting decrypted
        // passwords always re-requires the PIN, so it can't be a one-click
        // download like every other kind.
        return;
    }
  }

  // Accounts is the one kind whose Export button doesn't download immediately —
  // it opens the PIN-confirm form below instead.
  function handleExportClick(): void {
    if (kind === 'accounts') {
      setError(null);
      setStatus(null);
      setShowExportPin(true);
      return;
    }
    exportCurrent();
  }

  async function confirmExportAccounts(): Promise<void> {
    setError(null);
    const ids = selected.size > 0 ? [...selected] : undefined;
    const payload: { pin: string; ids?: string[] } = { pin: exportPin };
    if (ids) payload.ids = ids;
    const res = await sendRuntimeMessage<
      Result<{ accounts: ImportedAccount[]; defaultPassword?: string }>
    >({ type: MESSAGE_TYPES.EXPORT_ACCOUNTS, payload });
    setExportPin('');
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setShowExportPin(false);
    download(
      serializeAccountsExport(res.value.accounts, res.value.defaultPassword),
      'senmurv-accounts.json'
    );
    setStatus(t('exported.accounts', { count: res.value.accounts.length }));
  }

  function currentCount(): number {
    switch (kind) {
      case 'scripts':
        return scripts.length;
      case 'profiles':
        return profiles.length;
      case 'queryParams':
        return sets.length;
      case 'notes':
        return notes.length;
      case 'checklists':
        return checklists.length;
      case 'accounts':
        return accounts.length;
    }
  }

  // ── Import ──────────────────────────────────────────────────────────────────

  async function onImportFile(e: FileInputEvent): Promise<void> {
    setError(null);
    setStatus(null);
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-importing the same file
    if (!file) return;
    const text = await file.text();
    switch (kind) {
      case 'scripts': {
        const parsed = parseScriptsImport(text);
        if (!parsed.ok) {
          setError(errorText(parsed));
          return;
        }
        setPending({ kind: 'scripts', items: parsed.value });
        setPendingSel(parsed.value.map(() => true));
        return;
      }
      case 'profiles': {
        const parsed = parseProfilesImport(text);
        if (!parsed.ok) {
          setError(errorText(parsed));
          return;
        }
        setPending({ kind: 'profiles', items: parsed.value });
        setPendingSel(parsed.value.map(() => true));
        return;
      }
      case 'queryParams': {
        const parsed = parseQueryParamSetsImport(text);
        if (!parsed.ok) {
          setError(errorText(parsed));
          return;
        }
        setPending({ kind: 'queryParams', items: parsed.value });
        setPendingSel(parsed.value.map(() => true));
        return;
      }
      case 'notes': {
        const parsed = parseNotesImport(text);
        if (!parsed.ok) {
          setError(errorText(parsed));
          return;
        }
        setPending({ kind: 'notes', items: parsed.value });
        setPendingSel(parsed.value.map(() => true));
        return;
      }
      case 'checklists': {
        const parsed = parseChecklistsImport(text);
        if (!parsed.ok) {
          setError(errorText(parsed));
          return;
        }
        setPending({ kind: 'checklists', items: parsed.value });
        setPendingSel(parsed.value.map(() => true));
        return;
      }
      case 'accounts': {
        const parsed = parseAccountsImport(text);
        if (!parsed.ok) {
          setError(errorText(parsed));
          return;
        }
        const next: PendingImport = { kind: 'accounts', items: parsed.value.accounts };
        if (parsed.value.defaultPassword !== undefined) {
          next.defaultPassword = parsed.value.defaultPassword;
        }
        setPending(next);
        setPendingSel(parsed.value.accounts.map(() => true));
        return;
      }
    }
  }

  /** Staged-import panel rows: a readable label + a conflict flag, per kind. */
  function pendingRows(p: PendingImport): PendingRow[] {
    switch (p.kind) {
      case 'scripts':
        return p.items.map((imp, i) => ({
          key: `${imp.name}-${i}`,
          label: imp.isFolder === true ? `📁 ${imp.name}` : imp.name,
          conflict: importConflicts(scripts, imp),
        }));
      case 'profiles':
        return p.items.map((imp, i) => ({
          key: `${imp.name}-${i}`,
          label: profileLabel(imp.name, imp.target),
          conflict: profileImportConflicts(profiles, imp),
        }));
      case 'queryParams':
        return p.items.map((imp, i) => ({
          key: `${imp.name}-${i}`,
          label: imp.name,
          conflict: queryParamSetImportConflicts(sets, imp),
        }));
      case 'notes':
        return p.items.map((imp, i) => ({
          key: `${imp.title}-${i}`,
          label: imp.title.trim() === '' ? t('untitled') : imp.title,
          conflict: noteImportConflicts(notes, imp),
        }));
      case 'checklists':
        return p.items.map((imp, i) => ({
          key: `${imp.title}-${i}`,
          label: imp.title,
          conflict: checklistImportConflicts(checklists, imp),
        }));
      case 'accounts':
        // Accounts always keeps both (fresh id, de-duplicated name) rather
        // than offering an overwrite mode — an imported id came from a
        // different install, so matching it against a local account would be
        // a coincidence, not intent. "conflict" here is informational only:
        // it'll be saved under a suffixed name, not overwritten.
        return p.items.map((imp, i) => ({
          key: `${imp.name}-${i}`,
          label: imp.name,
          conflict: accounts.some((a) => a.name === imp.name),
        }));
    }
  }

  // Checking a staged folder's checkbox also selects its staged children (and
  // clearing it clears them) — mirrors the export tree's toggleSelectFolder, so
  // a folder can't look selected while a script inside it silently isn't.
  function togglePending(i: number): void {
    setPendingSel((prev) => {
      const next = prev.map((v, idx) => (idx === i ? !v : v));
      if (pending && pending.kind === 'scripts') {
        const folder = pending.items[i];
        if (folder?.isFolder === true && folder.id !== undefined) {
          const value = next[i]!;
          pending.items.forEach((item, idx) => {
            if (item.parentId === folder.id) next[idx] = value;
          });
        }
      }
      return next;
    });
  }

  // Checking an Accounts import group's checkbox selects every staged account
  // in that group in one go (and clearing it clears them) — the Accounts
  // equivalent of togglePending's folder cascade above, just driven by the
  // `group` field instead of a real staged folder item.
  function toggleGroupSelection(indices: number[]): void {
    setPendingSel((prev) => {
      const allSelected = indices.every((i) => prev[i]);
      const nextValue = !allSelected;
      return prev.map((v, i) => (indices.includes(i) ? nextValue : v));
    });
  }

  function cancelImport(): void {
    setPending(null);
    setPendingSel([]);
  }

  /** The chosen conflict mode, as shown inside the "Imported …" status. */
  function modeLabel(): string {
    return importMode === 'overwrite' ? t('mode.overwrite') : t('mode.keepBoth');
  }

  /** "Name (Cookie)" — a profile's name with the store it drives. */
  function profileLabel(name: string, target: ProfileTarget): string {
    return t('profileLabel', { name, target: t(PROFILE_TARGET_KEYS[target]) });
  }

  async function confirmImport(): Promise<void> {
    if (!pending) return;
    const now = Date.now();

    switch (pending.kind) {
      case 'scripts': {
        const chosen = pending.items.filter((_, i) => pendingSel[i]);
        if (chosen.length === 0) {
          cancelImport();
          return;
        }
        const next = applyScriptImport(scripts, chosen, importMode, now);
        const res = await sendRuntimeMessage<Result<SavedScript[]>>({
          type: MESSAGE_TYPES.SET_SCRIPTS,
          payload: { scripts: next },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setScripts(res.value);
        cancelImport();
        setStatus(t('imported.scripts', { count: chosen.length, mode: modeLabel() }));
        return;
      }
      case 'profiles': {
        const chosen = pending.items.filter((_, i) => pendingSel[i]);
        if (chosen.length === 0) {
          cancelImport();
          return;
        }
        const next = applyProfileImport(profiles, chosen, importMode, now);
        const res = await sendRuntimeMessage<Result<ValueProfile[]>>({
          type: MESSAGE_TYPES.SET_PROFILES,
          payload: { profiles: next },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setProfiles(res.value);
        cancelImport();
        setStatus(t('imported.profiles', { count: chosen.length, mode: modeLabel() }));
        return;
      }
      case 'queryParams': {
        const chosen = pending.items.filter((_, i) => pendingSel[i]);
        if (chosen.length === 0) {
          cancelImport();
          return;
        }
        const next = applyQueryParamSetImport(sets, chosen, importMode, now);
        const res = await sendRuntimeMessage<Result<QueryParamSet[]>>({
          type: MESSAGE_TYPES.SET_QUERY_PARAM_SETS,
          payload: { sets: next },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setSets(res.value);
        cancelImport();
        setStatus(t('imported.queryParams', { count: chosen.length, mode: modeLabel() }));
        return;
      }
      case 'notes': {
        const chosen = pending.items.filter((_, i) => pendingSel[i]);
        if (chosen.length === 0) {
          cancelImport();
          return;
        }
        const next = applyNoteImport(notes, chosen, importMode, now);
        const res = await sendRuntimeMessage<Result<Note[]>>({
          type: MESSAGE_TYPES.SET_NOTES,
          payload: { notes: next },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setNotes(res.value);
        cancelImport();
        setStatus(t('imported.notes', { count: chosen.length, mode: modeLabel() }));
        return;
      }
      case 'checklists': {
        const chosen = pending.items.filter((_, i) => pendingSel[i]);
        if (chosen.length === 0) {
          cancelImport();
          return;
        }
        const next = applyChecklistImport(checklists, chosen, importMode, now);
        const res = await sendRuntimeMessage<Result<Checklist[]>>({
          type: MESSAGE_TYPES.SET_CHECKLISTS,
          payload: { checklists: next },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setChecklists(res.value);
        cancelImport();
        setStatus(t('imported.checklists', { count: chosen.length, mode: modeLabel() }));
        return;
      }
      case 'accounts': {
        const chosen = pending.items.filter((_, i) => pendingSel[i]);
        if (chosen.length === 0) {
          cancelImport();
          return;
        }
        const payload: { accounts: ImportedAccount[]; defaultPassword?: string } = {
          accounts: chosen,
        };
        if (importDefaultPassword && pending.defaultPassword !== undefined) {
          payload.defaultPassword = pending.defaultPassword;
        }
        const res = await sendRuntimeMessage<Result<Account[]>>({
          type: MESSAGE_TYPES.IMPORT_ACCOUNTS,
          payload,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setAccounts(res.value);
        cancelImport();
        setStatus(t('imported.accounts', { count: chosen.length }));
        return;
      }
    }
  }

  // ── Rendering ───────────────────────────────────────────────────────────────

  /** Flat checkbox list — Profiles, Query params, Notes, My Tasks. */
  function renderFlatList(rows: ExportRow[], emptyHint: string): ReactElement {
    return (
      <ul className="script-list">
        {rows.length === 0 && <li className="hint">{emptyHint}</li>}
        {rows.map((row) => (
          <li key={row.id} className="script-row">
            <input
              type="checkbox"
              checked={selected.has(row.id)}
              onChange={() => toggleSelect(row.id)}
              title={t('selectForExport')}
            />
            <span className="script-name" dir="auto">
              {row.label}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  /** Scripts view: a read-only folder/child tree (grouping only, no drag/rename/run here). */
  function renderScriptsList(): ReactElement {
    const tree = buildScriptTree(scripts);
    return (
      <ul className="script-list">
        {scripts.length === 0 && <li className="hint">{t('empty.scripts')}</li>}
        {tree.map((g) => (
          <Fragment key={g.parent.id}>
            <li className="script-row">
              <input
                type="checkbox"
                checked={selected.has(g.parent.id)}
                onChange={() =>
                  g.parent.isFolder
                    ? toggleSelectFolder(
                        g.parent.id,
                        g.children.map((c) => c.id)
                      )
                    : toggleSelect(g.parent.id)
                }
                title={g.parent.isFolder ? t('selectFolderForExport') : t('selectForExport')}
              />
              <span className="script-name" dir="auto">
                {g.parent.isFolder && (
                  <span className="folder-icon" aria-hidden="true">
                    📁
                  </span>
                )}
                {g.parent.name}
                {g.parent.isFolder && <span className="dim"> ({g.children.length})</span>}
              </span>
            </li>
            {g.children.map((c) => (
              <li key={c.id} className="script-row script-child">
                <input
                  type="checkbox"
                  checked={selected.has(c.id)}
                  onChange={() => toggleSelect(c.id)}
                  title={t('selectForExport')}
                />
                <span className="script-name" dir="auto">
                  {c.name}
                </span>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
    );
  }

  /** Accounts view: grouped like the Accounts tab's own list — a group's
   *  checkbox selects/deselects every account in it at once. */
  function renderAccountsList(): ReactElement {
    if (accounts.length === 0) {
      return <p className="hint">{t('empty.accounts')}</p>;
    }
    return (
      <ul className="script-list">
        {groupAccounts(accounts).map((group) => {
          const ids = group.accounts.map((a) => a.id);
          const allSelected = ids.every((id) => selected.has(id));
          return (
            <Fragment key={group.name}>
              <li className="script-row folder-row">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => toggleSelectGroup(ids)}
                  title={t('selectGroupForExport')}
                />
                <span className="folder-name script-name" dir="auto">
                  {group.name === DEFAULT_GROUP_NAME ? t('defaultGroup') : group.name}
                </span>
                <span className="dim">{ids.length}</span>
              </li>
              {group.accounts.map((a) => (
                <li key={a.id} className="script-row script-child">
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    onChange={() => toggleSelect(a.id)}
                    title={t('selectForExport')}
                  />
                  <span className="script-name" dir="auto">
                    {a.name || a.address}
                  </span>
                </li>
              ))}
            </Fragment>
          );
        })}
      </ul>
    );
  }

  function renderList(): ReactElement {
    switch (kind) {
      case 'scripts':
        return renderScriptsList();
      case 'profiles':
        return renderFlatList(
          profiles.map((p) => ({
            id: p.id,
            label: profileLabel(p.name, p.target),
          })),
          t('empty.profiles')
        );
      case 'queryParams':
        return renderFlatList(
          sets.map((s) => ({ id: s.id, label: s.name })),
          t('empty.queryParams')
        );
      case 'notes':
        return renderFlatList(
          notes.map((n) => ({ id: n.id, label: n.title.trim() === '' ? t('untitled') : n.title })),
          t('empty.notes')
        );
      case 'checklists':
        return renderFlatList(
          checklists.map((c) => ({ id: c.id, label: c.title })),
          t('empty.checklists')
        );
      case 'accounts':
        return renderAccountsList();
    }
  }

  // pendingRows() rebuilds the tree/conflict-checks for the whole staged batch
  // (buildScriptTree + an O(n) conflict scan per item) — memoized so toggling
  // one checkbox, or any other unrelated re-render, doesn't redo that work.
  const rows = useMemo(
    () => (pending ? pendingRows(pending) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pending, scripts, profiles, sets, notes, checklists, accounts, t]
  );
  const hasConflicts = rows.some((r) => r.conflict);
  const selectedInPending = pendingSel.filter(Boolean).length;

  // Groups the staged Accounts import by `group` (Default-first, then
  // alphabetical — same bucketing as the main Accounts list), keeping each
  // entry's original index into pending.items/pendingSel so a group's
  // checkbox can select/deselect all of its members at once.
  const accountPendingGroups = useMemo(() => {
    if (!pending || pending.kind !== 'accounts') return [];
    return groupAccounts(pending.items.map((item, index) => ({ group: item.group, index })));
  }, [pending]);

  return (
    <div className="tab">
      <div className="row">
        <div className="chips">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              className={kind === k.key ? 'chip active' : 'chip'}
              onClick={() => setKind(k.key)}
            >
              {t(k.label)}
            </button>
          ))}
        </div>
      </div>

      <p className="hint">{t('intro')}</p>

      <div className="row">
        <button
          type="button"
          onClick={handleExportClick}
          disabled={currentCount() === 0 || (kind === 'accounts' && !accountsLockState?.isPinSet)}
        >
          {selected.size ? t('exportCount', { count: selected.size }) : tc('export')}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={kind === 'accounts' && !accountsLockState?.isPinSet}
        >
          {tc('import')}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden-file"
          onChange={(e) => void onImportFile(e)}
        />
      </div>

      {kind === 'accounts' && !accountsLockState?.isPinSet && (
        <p className="hint">{t('accountsNeedPin')}</p>
      )}

      {showExportPin && (
        <div className="row">
          <input
            className="name-input"
            type="password"
            inputMode="numeric"
            placeholder={t('pinPlaceholder')}
            aria-label={t('pinAria')}
            value={exportPin}
            onChange={(e) => setExportPin(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void confirmExportAccounts();
            }}
          />
          <button type="button" className="primary" onClick={() => void confirmExportAccounts()}>
            {t('confirmExport')}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowExportPin(false);
              setExportPin('');
            }}
          >
            {tc('cancel')}
          </button>
        </div>
      )}

      {pending && (
        <div className="import-panel">
          <h3 className="section-title">{t('importHeading', { count: pending.items.length })}</h3>
          <p className="hint">{t('importHint')}</p>
          {hasConflicts && pending.kind !== 'accounts' && (
            <div className="row">
              <span className="field-label">{t('someExist')}</span>
              <label className="checkbox-inline">
                <input
                  type="radio"
                  name="import-mode"
                  checked={importMode === 'overwrite'}
                  onChange={() => setImportMode('overwrite')}
                />
                {t('modeOption.overwrite')}
              </label>
              <label className="checkbox-inline">
                <input
                  type="radio"
                  name="import-mode"
                  checked={importMode === 'keep-both'}
                  onChange={() => setImportMode('keep-both')}
                />
                {t('modeOption.keepBoth')}
              </label>
            </div>
          )}
          {pending.kind === 'accounts' && pending.defaultPassword !== undefined && (
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={importDefaultPassword}
                onChange={(e) => setImportDefaultPassword(e.target.checked)}
              />
              {t('importDefaultPassword')}
            </label>
          )}
          {pending.kind === 'accounts' ? (
            <ul className="script-list">
              {accountPendingGroups.map((group) => {
                const indices = group.accounts.map((entry) => entry.index);
                const allSelected = indices.every((i) => pendingSel[i]);
                return (
                  <Fragment key={group.name}>
                    <li className="script-row folder-row">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => toggleGroupSelection(indices)}
                        title={t('selectGroup')}
                      />
                      <span className="folder-name script-name" dir="auto">
                        {group.name === DEFAULT_GROUP_NAME ? t('defaultGroup') : group.name}
                      </span>
                      <span className="dim">{indices.length}</span>
                    </li>
                    {indices.map((i) => {
                      const row = rows[i]!;
                      return (
                        <li key={row.key} className="script-row script-child">
                          <input
                            type="checkbox"
                            checked={pendingSel[i] ?? false}
                            onChange={() => togglePending(i)}
                          />
                          <span className="script-name" dir="auto">
                            {row.label}
                          </span>
                          {row.conflict && <span className="badge conflict">{t('exists')}</span>}
                        </li>
                      );
                    })}
                  </Fragment>
                );
              })}
            </ul>
          ) : (
            <ul className="script-list">
              {rows.map((row, i) => (
                <li key={row.key} className="script-row">
                  <input
                    type="checkbox"
                    checked={pendingSel[i] ?? false}
                    onChange={() => togglePending(i)}
                  />
                  <span className="script-name" dir="auto">
                    {row.label}
                  </span>
                  {row.conflict && <span className="badge conflict">{t('exists')}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <button type="button" className="primary" onClick={() => void confirmImport()}>
              {t('importCount', { count: selectedInPending })}
            </button>
            <button type="button" onClick={cancelImport}>
              {tc('cancel')}
            </button>
          </div>
        </div>
      )}

      {kind === 'accounts' && <p className="hint">{t('accountsHint')}</p>}
      {renderList()}

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
