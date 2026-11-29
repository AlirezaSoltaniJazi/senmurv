import EN from '@/locales/en/errors-import.json';
import { failureFactory } from '@/shared/errors';
import { uniqueName } from '@/shared/script-io';
import type { ImportMode } from '@/shared/script-io';
import type { QueryParam, QueryParamSet } from '@/shared/tools/query-params';
import type {
  AccountLocator,
  Checklist,
  Note,
  Result,
  Subtask,
  ValueProfile,
} from '@/shared/types';
import { newId } from '@/utils/id';

/**
 * Round-trippable JSON export/import for the four data kinds that don't
 * already have this: Value profiles, Query-param sets, Notes, Checklists
 * (Scripts already has its own module — `script-io.ts` — reused here only for
 * its `ImportMode` type and its generic `uniqueName` dedup helper). Each kind
 * mirrors `script-io.ts` function-for-function: `serialize*`, `parse*Import`,
 * `*ImportConflicts`, `apply*Import`.
 *
 * Accounts is a fifth, differently-shaped kind bolted on at the bottom: it has
 * no `apply*Import`/`*ImportConflicts` pair, because encrypting/decrypting a
 * saved password can only happen in the service worker (shared/crypto.ts) —
 * this module stays crypto-free like everywhere else in shared/. Only the
 * shape validation (`parseAccountsImport`) and the bundle wrapper
 * (`serializeAccountsExport`) live here; the actual export/import round trip
 * goes through the EXPORT_ACCOUNTS/IMPORT_ACCOUNTS messages instead of a pure
 * `apply*Import` function.
 */
export const DATA_SCHEMA_VERSION = 1;

/** Coded, translatable import failures (see src/locales/en/errors-import.json). */
const fail = failureFactory('errors-import', EN);

// ---------------------------------------------------------------------------
// Value profiles (Cookies + Storage tabs)
// ---------------------------------------------------------------------------

interface ProfileBundle {
  app: 'senmurv';
  type: 'profiles';
  schemaVersion: number;
  exportedAt: string;
  profiles: ValueProfile[];
}

/** A value profile accepted from an import file — id/timestamps optional (filled on save). */
export interface ImportedProfile {
  id?: string;
  name: string;
  target: ValueProfile['target'];
  key: string;
  path?: string;
  values: string[];
  prefix?: string;
  suffix?: string;
  enabled: boolean;
  createdAt?: number;
  updatedAt?: number;
}

/** Serialize value profiles to a versioned, timestamped JSON export bundle. */
export function serializeProfiles(profiles: ValueProfile[]): string {
  const bundle: ProfileBundle = {
    app: 'senmurv',
    type: 'profiles',
    schemaVersion: DATA_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profiles,
  };
  return JSON.stringify(bundle, null, 2);
}

function validateImportedProfile(value: unknown, index: number): Result<ImportedProfile> {
  if (typeof value !== 'object' || value === null) {
    return fail('field.mustBeObject', { path: `profiles[${index}]` });
  }
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string' || v.name.trim().length === 0) {
    return fail('field.mustBeNonEmptyString', { path: `profiles[${index}].name` });
  }
  if (v.target !== 'cookie' && v.target !== 'local' && v.target !== 'session') {
    return fail('field.mustBeTarget', { path: `profiles[${index}].target` });
  }
  if (typeof v.key !== 'string' || v.key.trim().length === 0) {
    return fail('field.mustBeNonEmptyString', { path: `profiles[${index}].key` });
  }
  if (!Array.isArray(v.values) || !v.values.every((x) => typeof x === 'string')) {
    return fail('field.mustBeStringArray', { path: `profiles[${index}].values` });
  }
  const out: ImportedProfile = {
    name: v.name,
    target: v.target,
    key: v.key,
    values: v.values,
    enabled: typeof v.enabled === 'boolean' ? v.enabled : true,
  };
  if (typeof v.id === 'string') out.id = v.id;
  if (typeof v.path === 'string') out.path = v.path;
  if (typeof v.prefix === 'string') out.prefix = v.prefix;
  if (typeof v.suffix === 'string') out.suffix = v.suffix;
  if (typeof v.createdAt === 'number') out.createdAt = v.createdAt;
  if (typeof v.updatedAt === 'number') out.updatedAt = v.updatedAt;
  return { ok: true, value: out };
}

/**
 * Parse an import file. Accepts a Senmurv bundle (`{ schemaVersion, profiles }`)
 * or a bare array of profiles. A bundle with an unsupported `schemaVersion` is
 * rejected; every item is validated field-by-field (fail-fast with the offending
 * index), mirroring `parseScriptsImport`.
 */
export function parseProfilesImport(text: string): Result<ImportedProfile[]> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return fail('json.invalid', { detail: (err as Error).message });
  }

  let rawList: unknown[];
  if (Array.isArray(data)) {
    rawList = data; // bare array — lenient, no schemaVersion
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.schemaVersion !== undefined && obj.schemaVersion !== DATA_SCHEMA_VERSION) {
      return fail('schema.unsupported', {
        expected: DATA_SCHEMA_VERSION,
        got: String(obj.schemaVersion),
      });
    }
    if (!Array.isArray(obj.profiles)) {
      return fail('bundle.noArray', { field: 'profiles' });
    }
    rawList = obj.profiles;
  } else {
    return fail('bundle.expected.profiles');
  }

  const profiles: ImportedProfile[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const r = validateImportedProfile(rawList[i], i);
    if (!r.ok) return r;
    profiles.push(r.value);
  }
  if (profiles.length === 0) {
    return fail('empty.profiles');
  }
  return { ok: true, value: profiles };
}

/** True if an imported profile collides with an existing one (by id or name). */
export function profileImportConflicts(
  current: ValueProfile[],
  imported: ImportedProfile
): boolean {
  return current.some(
    (p) => (imported.id ? p.id === imported.id : false) || p.name === imported.name
  );
}

/**
 * Merge imported profiles into the current list and return the new full list.
 * - `overwrite` (merge-by-id): items with a matching id replace it; others are
 *   added (keeping their id, or a fresh one if none).
 * - `keep-both` (append-as-new): every item gets a fresh id and a unique name,
 *   so nothing existing is touched.
 */
export function applyProfileImport(
  current: ValueProfile[],
  imported: ImportedProfile[],
  mode: ImportMode,
  now: number
): ValueProfile[] {
  const byId = new Map(current.map((p) => [p.id, p]));

  if (mode === 'keep-both') {
    const names = new Set(current.map((p) => p.name));
    for (const imp of imported) {
      const id = newId('prof_');
      const name = uniqueName(imp.name, names);
      names.add(name);
      const profile: ValueProfile = {
        id,
        name,
        target: imp.target,
        key: imp.key,
        values: imp.values,
        enabled: imp.enabled,
        createdAt: now,
        updatedAt: now,
      };
      if (imp.path !== undefined) profile.path = imp.path;
      if (imp.prefix !== undefined) profile.prefix = imp.prefix;
      if (imp.suffix !== undefined) profile.suffix = imp.suffix;
      byId.set(id, profile);
    }
    return [...byId.values()];
  }

  for (const imp of imported) {
    const id = imp.id ?? newId('prof_');
    const existing = byId.get(id);
    const profile: ValueProfile = {
      id,
      name: imp.name,
      target: imp.target,
      key: imp.key,
      values: imp.values,
      enabled: imp.enabled,
      createdAt: existing?.createdAt ?? imp.createdAt ?? now,
      updatedAt: now,
    };
    if (imp.path !== undefined) profile.path = imp.path;
    if (imp.prefix !== undefined) profile.prefix = imp.prefix;
    if (imp.suffix !== undefined) profile.suffix = imp.suffix;
    byId.set(id, profile);
  }
  return [...byId.values()];
}

// ---------------------------------------------------------------------------
// Query-param sets (Query params tool)
// ---------------------------------------------------------------------------

interface QueryParamSetBundle {
  app: 'senmurv';
  type: 'queryParamSets';
  schemaVersion: number;
  exportedAt: string;
  sets: QueryParamSet[];
}

/** A query-param set accepted from an import file — id/timestamps optional (filled on save). */
export interface ImportedQueryParamSet {
  id?: string;
  name: string;
  base: string;
  params: QueryParam[];
  hash: string;
  createdAt?: number;
  updatedAt?: number;
}

/** Serialize query-param sets to a versioned, timestamped JSON export bundle. */
export function serializeQueryParamSets(sets: QueryParamSet[]): string {
  const bundle: QueryParamSetBundle = {
    app: 'senmurv',
    type: 'queryParamSets',
    schemaVersion: DATA_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sets,
  };
  return JSON.stringify(bundle, null, 2);
}

function isImportedQueryParamArray(value: unknown): value is QueryParam[] {
  return (
    Array.isArray(value) &&
    value.every(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as Record<string, unknown>).name === 'string' &&
        typeof (p as Record<string, unknown>).value === 'string'
    )
  );
}

function validateImportedQueryParamSet(
  value: unknown,
  index: number
): Result<ImportedQueryParamSet> {
  if (typeof value !== 'object' || value === null) {
    return fail('field.mustBeObject', { path: `sets[${index}]` });
  }
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string' || v.name.trim().length === 0) {
    return fail('field.mustBeNonEmptyString', { path: `sets[${index}].name` });
  }
  if (typeof v.base !== 'string') {
    return fail('field.mustBeString', { path: `sets[${index}].base` });
  }
  if (!isImportedQueryParamArray(v.params)) {
    return fail('field.mustBeParamArray', { path: `sets[${index}].params` });
  }
  if (typeof v.hash !== 'string') {
    return fail('field.mustBeString', { path: `sets[${index}].hash` });
  }
  const out: ImportedQueryParamSet = { name: v.name, base: v.base, params: v.params, hash: v.hash };
  if (typeof v.id === 'string') out.id = v.id;
  if (typeof v.createdAt === 'number') out.createdAt = v.createdAt;
  if (typeof v.updatedAt === 'number') out.updatedAt = v.updatedAt;
  return { ok: true, value: out };
}

/**
 * Parse an import file. Accepts a Senmurv bundle (`{ schemaVersion, sets }`) or
 * a bare array of sets. A bundle with an unsupported `schemaVersion` is
 * rejected; every item is validated field-by-field (fail-fast with the
 * offending index), mirroring `parseScriptsImport`.
 */
export function parseQueryParamSetsImport(text: string): Result<ImportedQueryParamSet[]> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return fail('json.invalid', { detail: (err as Error).message });
  }

  let rawList: unknown[];
  if (Array.isArray(data)) {
    rawList = data; // bare array — lenient, no schemaVersion
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.schemaVersion !== undefined && obj.schemaVersion !== DATA_SCHEMA_VERSION) {
      return fail('schema.unsupported', {
        expected: DATA_SCHEMA_VERSION,
        got: String(obj.schemaVersion),
      });
    }
    if (!Array.isArray(obj.sets)) {
      return fail('bundle.noArray', { field: 'sets' });
    }
    rawList = obj.sets;
  } else {
    return fail('bundle.expected.sets');
  }

  const sets: ImportedQueryParamSet[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const r = validateImportedQueryParamSet(rawList[i], i);
    if (!r.ok) return r;
    sets.push(r.value);
  }
  if (sets.length === 0) {
    return fail('empty.sets');
  }
  return { ok: true, value: sets };
}

/** True if an imported query-param set collides with an existing one (by id or name). */
export function queryParamSetImportConflicts(
  current: QueryParamSet[],
  imported: ImportedQueryParamSet
): boolean {
  return current.some(
    (s) => (imported.id ? s.id === imported.id : false) || s.name === imported.name
  );
}

/**
 * Merge imported query-param sets into the current list and return the new
 * full list.
 * - `overwrite` (merge-by-id): items with a matching id replace it; others are
 *   added (keeping their id, or a fresh one if none).
 * - `keep-both` (append-as-new): every item gets a fresh id and a unique name,
 *   so nothing existing is touched.
 */
export function applyQueryParamSetImport(
  current: QueryParamSet[],
  imported: ImportedQueryParamSet[],
  mode: ImportMode,
  now: number
): QueryParamSet[] {
  const byId = new Map(current.map((s) => [s.id, s]));

  if (mode === 'keep-both') {
    const names = new Set(current.map((s) => s.name));
    for (const imp of imported) {
      const id = newId('qps_');
      const name = uniqueName(imp.name, names);
      names.add(name);
      byId.set(id, {
        id,
        name,
        base: imp.base,
        params: imp.params,
        hash: imp.hash,
        createdAt: now,
        updatedAt: now,
      });
    }
    return [...byId.values()];
  }

  for (const imp of imported) {
    const id = imp.id ?? newId('qps_');
    const existing = byId.get(id);
    byId.set(id, {
      id,
      name: imp.name,
      base: imp.base,
      params: imp.params,
      hash: imp.hash,
      createdAt: existing?.createdAt ?? imp.createdAt ?? now,
      updatedAt: now,
    });
  }
  return [...byId.values()];
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

interface NoteBundle {
  app: 'senmurv';
  type: 'notes';
  schemaVersion: number;
  exportedAt: string;
  notes: Note[];
}

/** A note accepted from an import file — id/timestamps optional (filled on save). */
export interface ImportedNote {
  id?: string;
  title: string;
  body: string;
  createdAt?: number;
  updatedAt?: number;
  favorite?: boolean;
}

/** Serialize notes to a versioned, timestamped JSON export bundle. */
export function serializeNotes(notes: Note[]): string {
  const bundle: NoteBundle = {
    app: 'senmurv',
    type: 'notes',
    schemaVersion: DATA_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    notes,
  };
  return JSON.stringify(bundle, null, 2);
}

function validateImportedNote(value: unknown, index: number): Result<ImportedNote> {
  if (typeof value !== 'object' || value === null) {
    return fail('field.mustBeObject', { path: `notes[${index}]` });
  }
  const v = value as Record<string, unknown>;
  if (typeof v.title !== 'string') {
    return fail('field.mustBeString', { path: `notes[${index}].title` });
  }
  if (typeof v.body !== 'string') {
    return fail('field.mustBeString', { path: `notes[${index}].body` });
  }
  const out: ImportedNote = { title: v.title, body: v.body };
  if (typeof v.id === 'string') out.id = v.id;
  if (typeof v.createdAt === 'number') out.createdAt = v.createdAt;
  if (typeof v.updatedAt === 'number') out.updatedAt = v.updatedAt;
  if (typeof v.favorite === 'boolean') out.favorite = v.favorite;
  return { ok: true, value: out };
}

/**
 * Parse an import file. Accepts a Senmurv bundle (`{ schemaVersion, notes }`)
 * or a bare array of notes. A bundle with an unsupported `schemaVersion` is
 * rejected; every item is validated field-by-field (fail-fast with the
 * offending index), mirroring `parseScriptsImport`.
 */
export function parseNotesImport(text: string): Result<ImportedNote[]> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return fail('json.invalid', { detail: (err as Error).message });
  }

  let rawList: unknown[];
  if (Array.isArray(data)) {
    rawList = data; // bare array — lenient, no schemaVersion
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.schemaVersion !== undefined && obj.schemaVersion !== DATA_SCHEMA_VERSION) {
      return fail('schema.unsupported', {
        expected: DATA_SCHEMA_VERSION,
        got: String(obj.schemaVersion),
      });
    }
    if (!Array.isArray(obj.notes)) {
      return fail('bundle.noArray', { field: 'notes' });
    }
    rawList = obj.notes;
  } else {
    return fail('bundle.expected.notes');
  }

  const notes: ImportedNote[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const r = validateImportedNote(rawList[i], i);
    if (!r.ok) return r;
    notes.push(r.value);
  }
  if (notes.length === 0) {
    return fail('empty.notes');
  }
  return { ok: true, value: notes };
}

/** True if an imported note collides with an existing one (by id or title). */
export function noteImportConflicts(current: Note[], imported: ImportedNote): boolean {
  return current.some(
    (n) => (imported.id ? n.id === imported.id : false) || n.title === imported.title
  );
}

/**
 * Merge imported notes into the current list and return the new full list.
 * - `overwrite` (merge-by-id): items with a matching id replace it; others are
 *   added (keeping their id, or a fresh one if none).
 * - `keep-both` (append-as-new): every item gets a fresh id and a unique
 *   title, so nothing existing is touched.
 */
export function applyNoteImport(
  current: Note[],
  imported: ImportedNote[],
  mode: ImportMode,
  now: number
): Note[] {
  const byId = new Map(current.map((n) => [n.id, n]));

  if (mode === 'keep-both') {
    const titles = new Set(current.map((n) => n.title));
    for (const imp of imported) {
      const id = newId('note_');
      const title = uniqueName(imp.title, titles);
      titles.add(title);
      const note: Note = { id, title, body: imp.body, createdAt: now, updatedAt: now };
      if (imp.favorite !== undefined) note.favorite = imp.favorite;
      byId.set(id, note);
    }
    return [...byId.values()];
  }

  for (const imp of imported) {
    const id = imp.id ?? newId('note_');
    const existing = byId.get(id);
    const note: Note = {
      id,
      title: imp.title,
      body: imp.body,
      createdAt: existing?.createdAt ?? imp.createdAt ?? now,
      updatedAt: now,
    };
    if (imp.favorite !== undefined) note.favorite = imp.favorite;
    byId.set(id, note);
  }
  return [...byId.values()];
}

// ---------------------------------------------------------------------------
// Checklists (My Tasks)
// ---------------------------------------------------------------------------

interface ChecklistBundle {
  app: 'senmurv';
  type: 'checklists';
  schemaVersion: number;
  exportedAt: string;
  checklists: Checklist[];
}

/** A subtask accepted from an import file — id optional (filled on save). */
export interface ImportedSubtask {
  id?: string;
  title: string;
  done: boolean;
}

/** A checklist accepted from an import file — id/timestamps optional (filled on save). */
export interface ImportedChecklist {
  id?: string;
  title: string;
  subtasks: ImportedSubtask[];
  done: boolean;
  deadline: number | null;
  createdAt?: number;
  updatedAt?: number;
  important?: boolean;
}

/** Serialize checklists to a versioned, timestamped JSON export bundle. */
export function serializeChecklists(checklists: Checklist[]): string {
  const bundle: ChecklistBundle = {
    app: 'senmurv',
    type: 'checklists',
    schemaVersion: DATA_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    checklists,
  };
  return JSON.stringify(bundle, null, 2);
}

function validateImportedSubtask(
  value: unknown,
  checklistIndex: number,
  subIndex: number
): Result<ImportedSubtask> {
  if (typeof value !== 'object' || value === null) {
    return fail('field.mustBeObject', {
      path: `checklists[${checklistIndex}].subtasks[${subIndex}]`,
    });
  }
  const v = value as Record<string, unknown>;
  if (typeof v.title !== 'string') {
    return fail('field.mustBeString', {
      path: `checklists[${checklistIndex}].subtasks[${subIndex}].title`,
    });
  }
  if (typeof v.done !== 'boolean') {
    return fail('field.mustBeBoolean', {
      path: `checklists[${checklistIndex}].subtasks[${subIndex}].done`,
    });
  }
  const out: ImportedSubtask = { title: v.title, done: v.done };
  if (typeof v.id === 'string') out.id = v.id;
  return { ok: true, value: out };
}

function validateImportedChecklist(value: unknown, index: number): Result<ImportedChecklist> {
  if (typeof value !== 'object' || value === null) {
    return fail('field.mustBeObject', { path: `checklists[${index}]` });
  }
  const v = value as Record<string, unknown>;
  if (typeof v.title !== 'string' || v.title.trim().length === 0) {
    return fail('field.mustBeNonEmptyString', { path: `checklists[${index}].title` });
  }
  if (!Array.isArray(v.subtasks)) {
    return fail('field.mustBeArray', { path: `checklists[${index}].subtasks` });
  }
  const subtasks: ImportedSubtask[] = [];
  for (let i = 0; i < v.subtasks.length; i += 1) {
    const r = validateImportedSubtask(v.subtasks[i], index, i);
    if (!r.ok) return r;
    subtasks.push(r.value);
  }
  if (typeof v.done !== 'boolean') {
    return fail('field.mustBeBoolean', { path: `checklists[${index}].done` });
  }
  if (v.deadline !== null && typeof v.deadline !== 'number') {
    return fail('field.mustBeNumberOrNull', { path: `checklists[${index}].deadline` });
  }
  const out: ImportedChecklist = { title: v.title, subtasks, done: v.done, deadline: v.deadline };
  if (typeof v.id === 'string') out.id = v.id;
  if (typeof v.createdAt === 'number') out.createdAt = v.createdAt;
  if (typeof v.updatedAt === 'number') out.updatedAt = v.updatedAt;
  if (typeof v.important === 'boolean') out.important = v.important;
  return { ok: true, value: out };
}

/**
 * Parse an import file. Accepts a Senmurv bundle (`{ schemaVersion, checklists }`)
 * or a bare array of checklists. A bundle with an unsupported `schemaVersion`
 * is rejected; every item (and every inline subtask) is validated
 * field-by-field (fail-fast with the offending index), mirroring
 * `parseScriptsImport`.
 */
export function parseChecklistsImport(text: string): Result<ImportedChecklist[]> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return fail('json.invalid', { detail: (err as Error).message });
  }

  let rawList: unknown[];
  if (Array.isArray(data)) {
    rawList = data; // bare array — lenient, no schemaVersion
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.schemaVersion !== undefined && obj.schemaVersion !== DATA_SCHEMA_VERSION) {
      return fail('schema.unsupported', {
        expected: DATA_SCHEMA_VERSION,
        got: String(obj.schemaVersion),
      });
    }
    if (!Array.isArray(obj.checklists)) {
      return fail('bundle.noArray', { field: 'checklists' });
    }
    rawList = obj.checklists;
  } else {
    return fail('bundle.expected.checklists');
  }

  const checklists: ImportedChecklist[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const r = validateImportedChecklist(rawList[i], i);
    if (!r.ok) return r;
    checklists.push(r.value);
  }
  if (checklists.length === 0) {
    return fail('empty.checklists');
  }
  return { ok: true, value: checklists };
}

/** True if an imported checklist collides with an existing one (by id or title). */
export function checklistImportConflicts(
  current: Checklist[],
  imported: ImportedChecklist
): boolean {
  return current.some(
    (c) => (imported.id ? c.id === imported.id : false) || c.title === imported.title
  );
}

/**
 * Merge imported checklists into the current list and return the new full
 * list. Subtasks travel inline with their parent.
 * - `overwrite` (merge-by-id): items with a matching id replace it; others are
 *   added (keeping their id, or a fresh one if none). Subtasks keep their id,
 *   or get a fresh one if none.
 * - `keep-both` (append-as-new): every item gets a fresh id and a unique
 *   title, and every subtask gets a fresh id, so nothing existing is touched.
 */
export function applyChecklistImport(
  current: Checklist[],
  imported: ImportedChecklist[],
  mode: ImportMode,
  now: number
): Checklist[] {
  const byId = new Map(current.map((c) => [c.id, c]));

  if (mode === 'keep-both') {
    const titles = new Set(current.map((c) => c.title));
    for (const imp of imported) {
      const id = newId('chk_');
      const title = uniqueName(imp.title, titles);
      titles.add(title);
      const subtasks: Subtask[] = imp.subtasks.map((s) => ({
        id: newId('sub_'),
        title: s.title,
        done: s.done,
      }));
      const checklist: Checklist = {
        id,
        title,
        subtasks,
        done: imp.done,
        deadline: imp.deadline,
        createdAt: now,
        updatedAt: now,
      };
      if (imp.important !== undefined) checklist.important = imp.important;
      byId.set(id, checklist);
    }
    return [...byId.values()];
  }

  for (const imp of imported) {
    const id = imp.id ?? newId('chk_');
    const existing = byId.get(id);
    const subtasks: Subtask[] = imp.subtasks.map((s) => ({
      id: s.id ?? newId('sub_'),
      title: s.title,
      done: s.done,
    }));
    const checklist: Checklist = {
      id,
      title: imp.title,
      subtasks,
      done: imp.done,
      deadline: imp.deadline,
      createdAt: existing?.createdAt ?? imp.createdAt ?? now,
      updatedAt: now,
    };
    if (imp.important !== undefined) checklist.important = imp.important;
    byId.set(id, checklist);
  }
  return [...byId.values()];
}

// ---------------------------------------------------------------------------
// Accounts (saved logins) — see the module comment for why this kind is shaped
// differently from the four above.
// ---------------------------------------------------------------------------

interface AccountsBundle {
  app: 'senmurv';
  type: 'accounts';
  schemaVersion: number;
  exportedAt: string;
  accounts: ImportedAccount[];
  defaultPassword?: string;
}

/**
 * One saved account as it appears in an Accounts export/import file. Unlike
 * a stored `Account`, the password here is plaintext — this file is exactly
 * as sensitive as the accounts themselves, which is why EXPORT_ACCOUNTS
 * requires re-entering the PIN and IMPORT_ACCOUNTS requires one to already
 * be set up (both enforced in the service worker, never here).
 */
export interface ImportedAccount {
  name: string;
  address: string;
  username: string;
  useDefaultPassword: boolean;
  password?: string;
  usernameField: AccountLocator;
  passwordField: AccountLocator;
  loginButton: AccountLocator;
  group?: string;
  description?: string;
}

/** Wrap already-decrypted accounts (and optionally the default password) in
 *  a versioned, timestamped JSON export bundle. `accounts`/`defaultPassword`
 *  must already be plaintext — decrypting them is EXPORT_ACCOUNTS's job. */
export function serializeAccountsExport(
  accounts: ImportedAccount[],
  defaultPassword?: string
): string {
  const bundle: AccountsBundle = {
    app: 'senmurv',
    type: 'accounts',
    schemaVersion: DATA_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    accounts,
  };
  if (defaultPassword !== undefined) bundle.defaultPassword = defaultPassword;
  return JSON.stringify(bundle, null, 2);
}

function isAccountLocator(value: unknown): value is AccountLocator {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (v.kind === 'css' || v.kind === 'xpath') && typeof v.query === 'string';
}

function validateImportedAccount(value: unknown, index: number): Result<ImportedAccount> {
  if (typeof value !== 'object' || value === null) {
    return fail('field.mustBeObject', { path: `accounts[${index}]` });
  }
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string') {
    return fail('field.mustBeString', { path: `accounts[${index}].name` });
  }
  if (typeof v.address !== 'string') {
    return fail('field.mustBeString', { path: `accounts[${index}].address` });
  }
  if (typeof v.username !== 'string') {
    return fail('field.mustBeString', { path: `accounts[${index}].username` });
  }
  if (typeof v.useDefaultPassword !== 'boolean') {
    return fail('field.mustBeBoolean', { path: `accounts[${index}].useDefaultPassword` });
  }
  if (!isAccountLocator(v.usernameField)) {
    return fail('field.mustBeLocator', { path: `accounts[${index}].usernameField` });
  }
  if (!isAccountLocator(v.passwordField)) {
    return fail('field.mustBeLocator', { path: `accounts[${index}].passwordField` });
  }
  if (!isAccountLocator(v.loginButton)) {
    return fail('field.mustBeLocator', { path: `accounts[${index}].loginButton` });
  }
  if (!v.useDefaultPassword && (typeof v.password !== 'string' || v.password.trim() === '')) {
    return fail('account.needsPassword', { path: `accounts[${index}]` });
  }
  const out: ImportedAccount = {
    name: v.name,
    address: v.address,
    username: v.username,
    useDefaultPassword: v.useDefaultPassword,
    usernameField: v.usernameField,
    passwordField: v.passwordField,
    loginButton: v.loginButton,
  };
  if (typeof v.password === 'string') out.password = v.password;
  if (typeof v.group === 'string') out.group = v.group;
  if (typeof v.description === 'string') out.description = v.description;
  return { ok: true, value: out };
}

/**
 * Parse an Accounts import file. Accepts a Senmurv bundle
 * (`{ schemaVersion, accounts, defaultPassword? }`) or a bare array of
 * accounts. Every item is validated field-by-field (fail-fast with the
 * offending index), mirroring `parseNotesImport`. Purely shape validation —
 * the returned `password`/`defaultPassword` stay plaintext strings; nothing
 * here touches encryption.
 */
export function parseAccountsImport(
  text: string
): Result<{ accounts: ImportedAccount[]; defaultPassword?: string }> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return fail('json.invalid', { detail: (err as Error).message });
  }

  let rawList: unknown[];
  let defaultPassword: string | undefined;
  if (Array.isArray(data)) {
    rawList = data; // bare array — lenient, no schemaVersion, no default password
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.schemaVersion !== undefined && obj.schemaVersion !== DATA_SCHEMA_VERSION) {
      return fail('schema.unsupported', {
        expected: DATA_SCHEMA_VERSION,
        got: String(obj.schemaVersion),
      });
    }
    if (!Array.isArray(obj.accounts)) {
      return fail('bundle.noArray', { field: 'accounts' });
    }
    rawList = obj.accounts;
    if (typeof obj.defaultPassword === 'string') defaultPassword = obj.defaultPassword;
  } else {
    return fail('bundle.expected.accounts');
  }

  const accounts: ImportedAccount[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const r = validateImportedAccount(rawList[i], i);
    if (!r.ok) return r;
    accounts.push(r.value);
  }
  if (accounts.length === 0) {
    return fail('empty.accounts');
  }
  const result: { accounts: ImportedAccount[]; defaultPassword?: string } = { accounts };
  if (defaultPassword !== undefined) result.defaultPassword = defaultPassword;
  return { ok: true, value: result };
}
