import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import {
  buildDayBlocks,
  buildMonthGrid,
  distinctTags,
  distinctTitles,
  entryDurationMs,
  formatDuration,
  isActive,
  isRunning,
  rootId,
  tagColorClass,
  tagsByDay,
  totalsByDay,
} from '@/shared/tasks';
import type { Result, TimeEntry } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import { newId } from '@/utils/id';
import { AutocompleteInput } from './AutocompleteInput';
import { TagColorsContext } from './TagColorsContext';
import { TaskCalendarView } from './TaskCalendarView';
import { TaskListView } from './TaskListView';
import { TaskRow } from './TaskRow';
import { TrackExport } from './TrackExport';

type View = 'list' | 'calendar';

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

function firstStart(entry: TimeEntry): number {
  return entry.intervals[0]?.start ?? entry.createdAt;
}

/** Close the last open interval at `at`, leaving already-closed intervals as-is. */
function closeOpenInterval(entry: TimeEntry, at: number): TimeEntry['intervals'] {
  return entry.intervals.map((iv, i) =>
    i === entry.intervals.length - 1 && iv.end === null ? { ...iv, end: at } : iv
  );
}

interface Props {
  /** Bumped by the header refresh button to re-pull data from storage. */
  reloadNonce: number;
  /** Tag → palette-index overrides (from Settings), shared via context. */
  tagColors: Record<string, number>;
}

export function TrackTab({ reloadNonce, tagColors }: Props): ReactElement {
  const t = useT('track');
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [title, setTitle] = useState('');
  const [tag, setTag] = useState('');
  const [view, setView] = useState<View>('list');
  const [cursor, setCursor] = useState<{ year: number; month: number }>(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<number>(nowMs);

  // Load persisted tasks on mount and whenever the refresh button bumps the nonce.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await sendRuntimeMessage<Result<TimeEntry[]>>({ type: MESSAGE_TYPES.GET_TASKS });
      if (!cancelled && res.ok) setEntries(res.value);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  // Tick once a second only while something is actually running. The immediate
  // refresh makes a just-started timer show live time without a 1s delay.
  const running = entries.some(isRunning);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Auto-dismiss the transient success message after 5 seconds.
  useEffect(() => {
    if (status === null) return undefined;
    const id = setTimeout(() => setStatus(null), 5000);
    return () => clearTimeout(id);
  }, [status]);

  async function persist(entry: TimeEntry): Promise<boolean> {
    const res = await sendRuntimeMessage<Result<TimeEntry[]>>({
      type: MESSAGE_TYPES.SAVE_TASK,
      payload: { entry },
    });
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setEntries(res.value);
    return true;
  }

  async function start(): Promise<void> {
    setError(null);
    setStatus(null);
    const trimmed = title.trim();
    if (!trimmed) {
      setError(t('titleRequired'));
      return;
    }
    const at = nowMs();
    const entry: TimeEntry = {
      id: newId('tsk_'),
      title: trimmed,
      tag: tag.trim(),
      intervals: [{ start: at, end: null }],
      stoppedAt: null,
      createdAt: at,
      updatedAt: at,
    };
    setNow(at);
    if (await persist(entry)) setTitle(''); // keep the tag for fast re-entry
  }

  async function pause(entry: TimeEntry): Promise<void> {
    if (!isRunning(entry)) return;
    const at = nowMs();
    setNow(at);
    await persist({ ...entry, intervals: closeOpenInterval(entry, at), updatedAt: at });
  }

  async function resume(entry: TimeEntry): Promise<void> {
    if (!isActive(entry) || isRunning(entry)) return;
    const at = nowMs();
    setNow(at);
    await persist({
      ...entry,
      intervals: [...entry.intervals, { start: at, end: null }],
      updatedAt: at,
    });
  }

  async function stop(entry: TimeEntry): Promise<void> {
    if (!isActive(entry)) return;
    const at = nowMs();
    setNow(at);
    await persist({
      ...entry,
      intervals: closeOpenInterval(entry, at),
      stoppedAt: at,
      updatedAt: at,
    });
  }

  async function rerun(entry: TimeEntry): Promise<void> {
    setError(null);
    setStatus(null);
    const root = rootId(entry);
    const source = entries.find((e) => e.id === root) ?? entry;
    const at = nowMs();
    const child: TimeEntry = {
      id: newId('tsk_'),
      title: source.title,
      tag: source.tag,
      intervals: [{ start: at, end: null }],
      stoppedAt: null,
      createdAt: at,
      updatedAt: at,
      parentId: root,
    };
    setNow(at);
    await persist(child);
  }

  function toggleImportant(entry: TimeEntry): void {
    void persist({ ...entry, important: !entry.important, updatedAt: nowMs() });
  }

  async function saveEdit(entry: TimeEntry): Promise<void> {
    setError(null);
    if (await persist({ ...entry, updatedAt: nowMs() })) {
      setEditingId(null);
      setStatus(t('saved'));
    }
  }

  async function clearAll(): Promise<void> {
    if (entries.length === 0) return;
    if (!window.confirm(t('clearAllConfirm', { count: entries.length }))) {
      return;
    }
    setError(null);
    const res = await sendRuntimeMessage<Result<TimeEntry[]>>({ type: MESSAGE_TYPES.CLEAR_TASKS });
    if (res.ok) {
      setEntries(res.value);
      setEditingId(null);
      setExpanded(new Set());
      setStatus(t('clearedAll'));
    } else {
      setError(res.error);
    }
  }

  async function remove(id: string): Promise<void> {
    const target = entries.find((e) => e.id === id);
    if (target && !window.confirm(t('deleteConfirm', { title: target.title }))) return;
    const res = await sendRuntimeMessage<Result<TimeEntry[]>>({
      type: MESSAGE_TYPES.DELETE_TASK,
      payload: { id },
    });
    if (res.ok) {
      setEntries(res.value);
      if (editingId === id) setEditingId(null);
      // expanded is keyed `${dayKey}|${rootId}` (see TaskBlockView) — drop any
      // block key rooted at the deleted entry; a no-op if it was a non-root child.
      setExpanded((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const key of prev) {
          if (key.endsWith(`|${id}`)) {
            next.delete(key);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    } else {
      setError(res.error);
    }
  }

  function shiftMonth(delta: number): void {
    setCursor((c) => {
      const total = c.year * 12 + c.month + delta;
      return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
    });
    setSelectedDay(null);
  }

  function selectDay(key: string): void {
    setSelectedDay((prev) => (prev === key ? null : key));
  }

  function toggleExpand(key: string): void {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Memoized on their real dependencies (not "every render") — these
  // previously recomputed on every keystroke in the title/tag inputs, every
  // expand/collapse toggle, etc., not just when entries/now/cursor actually
  // changed. dayBlocks/totals still depend on `now` and so still recompute
  // every second while a timer runs (they show live elapsed time) — that
  // part is inherent, not a bug.
  const activeEntries = useMemo(
    () => [...entries].filter(isActive).sort((a, b) => firstStart(b) - firstStart(a)),
    [entries]
  );
  // Starred but not currently running/paused — Active already covers the
  // starred-and-live case, so this section never duplicates it.
  const importantEntries = useMemo(
    () =>
      [...entries]
        .filter((e) => e.important === true && !isActive(e))
        .sort((a, b) => firstStart(b) - firstStart(a)),
    [entries]
  );
  const dayBlocks = useMemo(() => buildDayBlocks(entries, now), [entries, now]);
  const grid = useMemo(
    () => buildMonthGrid(cursor.year, cursor.month),
    [cursor.year, cursor.month]
  );
  const totals = useMemo(() => totalsByDay(entries, now), [entries, now]);
  // One pass for the whole month, instead of the calendar re-scanning every
  // entry for each of its 42 cells.
  const tagsPerDay = useMemo(() => tagsByDay(entries), [entries]);
  const tags = useMemo(() => distinctTags(entries), [entries]);
  const titles = useMemo(() => distinctTitles(entries), [entries]);

  return (
    <TagColorsContext.Provider value={tagColors}>
      <div className="tab">
        <AutocompleteInput
          className="name-input"
          placeholder={t('titlePlaceholder')}
          ariaLabel={t('titleLabel')}
          value={title}
          onChange={setTitle}
          options={titles}
          onEnter={() => void start()}
        />
        <div className="row">
          <AutocompleteInput
            className="name-input"
            wrapperClassName="tag-autocomplete"
            placeholder={t('tagPlaceholder')}
            ariaLabel={t('tagLabel')}
            value={tag}
            onChange={setTag}
            options={tags}
            onEnter={() => void start()}
          />
          <button type="button" className="primary" onClick={() => void start()}>
            {t('start')}
          </button>
        </div>

        {activeEntries.length > 0 && (
          <>
            <h3 className="section-title">{t('active')}</h3>
            <ul className="running-list">
              {activeEntries.map((entry) => (
                <li
                  key={entry.id}
                  className={`running-row ${isRunning(entry) ? 'is-running' : 'is-paused'}`}
                >
                  <button
                    type="button"
                    className={entry.important ? 'star-toggle active' : 'star-toggle'}
                    onClick={() => toggleImportant(entry)}
                    aria-pressed={entry.important === true}
                    aria-label={entry.important ? t('unmarkImportant') : t('markImportant')}
                    title={entry.important ? t('important') : t('markImportant')}
                  >
                    {entry.important ? '★' : '☆'}
                  </button>
                  <span className={`task-tag ${tagColorClass(entry.tag, tagColors)}`} dir="auto">
                    {entry.tag || t('untagged')}
                  </span>
                  <span className="running-title" dir="auto">
                    {entry.title}
                  </span>
                  <span className="running-elapsed" dir="ltr">
                    {formatDuration(entryDurationMs(entry, now))}
                  </span>
                  <span className="running-actions">
                    {isRunning(entry) ? (
                      <button type="button" onClick={() => void pause(entry)}>
                        {t('pause')}
                      </button>
                    ) : (
                      <button type="button" className="primary" onClick={() => void resume(entry)}>
                        {t('resume')}
                      </button>
                    )}
                    <button type="button" className="danger" onClick={() => void stop(entry)}>
                      {t('stop')}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        {importantEntries.length > 0 && (
          <>
            <h3 className="section-title">{t('important')}</h3>
            <ul className="task-list">
              {importantEntries.map((entry) => (
                <TaskRow
                  key={entry.id}
                  entry={entry}
                  now={now}
                  isEditing={editingId === entry.id}
                  titleOptions={titles}
                  tagOptions={tags}
                  onRerun={(e) => void rerun(e)}
                  onStartEdit={(id) => setEditingId(id)}
                  onCancelEdit={() => setEditingId(null)}
                  onSave={(e) => void saveEdit(e)}
                  onDelete={(id) => void remove(id)}
                  onToggleImportant={toggleImportant}
                />
              ))}
            </ul>
          </>
        )}

        <TrackExport entries={entries} />

        <div className="row">
          <button
            type="button"
            className="danger"
            onClick={() => void clearAll()}
            disabled={entries.length === 0}
            title={t('clearAllTitle')}
          >
            {t('clearAll')}
          </button>
        </div>

        <div className="chips view-toggle">
          <button
            type="button"
            className={view === 'list' ? 'chip active' : 'chip'}
            onClick={() => setView('list')}
          >
            {t('view.list')}
          </button>
          <button
            type="button"
            className={view === 'calendar' ? 'chip active' : 'chip'}
            onClick={() => setView('calendar')}
          >
            {t('view.calendar')}
          </button>
        </div>

        {view === 'list' ? (
          <TaskListView
            days={dayBlocks}
            now={now}
            expanded={expanded}
            editingId={editingId}
            titleOptions={titles}
            tagOptions={tags}
            onToggleExpand={toggleExpand}
            onRerun={(entry) => void rerun(entry)}
            onStartEdit={(id) => setEditingId(id)}
            onCancelEdit={() => setEditingId(null)}
            onSave={(entry) => void saveEdit(entry)}
            onDelete={(id) => void remove(id)}
            onToggleImportant={toggleImportant}
          />
        ) : (
          <TaskCalendarView
            tagsPerDay={tagsPerDay}
            dayBlocks={dayBlocks}
            grid={grid}
            totals={totals}
            now={now}
            selectedDay={selectedDay}
            expanded={expanded}
            editingId={editingId}
            titleOptions={titles}
            tagOptions={tags}
            onSelectDay={selectDay}
            onPrevMonth={() => shiftMonth(-1)}
            onNextMonth={() => shiftMonth(1)}
            onToggleExpand={toggleExpand}
            onRerun={(entry) => void rerun(entry)}
            onStartEdit={(id) => setEditingId(id)}
            onCancelEdit={() => setEditingId(null)}
            onSave={(entry) => void saveEdit(entry)}
            onDelete={(id) => void remove(id)}
            onToggleImportant={toggleImportant}
          />
        )}

        {status && <p className="status">{status}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </TagColorsContext.Provider>
  );
}
