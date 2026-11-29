import { useContext, useState } from 'react';
import type { ReactElement } from 'react';
import {
  entryDurationMs,
  formatDuration,
  fromLocalInputValue,
  isActive,
  isPaused,
  isRunning,
  tagColorClass,
  toLocalInputValue,
} from '@/shared/tasks';
import type { TimeEntry, TimeInterval } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import { newId } from '@/utils/id';
import { AutocompleteInput } from './AutocompleteInput';
import { IconActionButton } from './IconActionButton';
import { TagColorsContext } from './TagColorsContext';

interface TaskRowProps {
  entry: TimeEntry;
  now: number;
  isEditing: boolean;
  /** Existing titles/tags for the inline editor's typeahead. */
  titleOptions: string[];
  tagOptions: string[];
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSave: (entry: TimeEntry) => void;
  onDelete: (id: string) => void;
  onToggleImportant: (entry: TimeEntry) => void;
  /** When set, render as a child run: show this time-range label instead of tag+title. */
  runLabel?: string;
  /** When provided and the entry is stopped, show a Re-run button. */
  onRerun?: (entry: TimeEntry) => void;
}

interface IntervalDraft {
  /** Stable synthetic id — React's list key, so a row's DOM node (focus, IME
   *  state) tracks the interval itself rather than its shifting array index. */
  id: string;
  start: string;
  end: string;
}

interface EditFormProps {
  entry: TimeEntry;
  titleOptions: string[];
  tagOptions: string[];
  onSave: (entry: TimeEntry) => void;
  onCancel: () => void;
}

/** Inline editor — mounted only while editing, so its state seeds fresh from `entry`. */
function TaskEditForm({
  entry,
  titleOptions,
  tagOptions,
  onSave,
  onCancel,
}: EditFormProps): ReactElement {
  const t = useT('track');
  const tc = useT('common');
  const [title, setTitle] = useState(entry.title);
  const [tag, setTag] = useState(entry.tag);
  const [rows, setRows] = useState<IntervalDraft[]>(() =>
    entry.intervals.length > 0
      ? entry.intervals.map((iv) => ({
          id: newId('ivl_'),
          start: toLocalInputValue(iv.start),
          end: iv.end === null ? '' : toLocalInputValue(iv.end),
        }))
      : [{ id: newId('ivl_'), start: toLocalInputValue(entry.createdAt), end: '' }]
  );
  const [rowError, setRowError] = useState<string | null>(null);

  function updateRow(index: number, field: keyof IntervalDraft, value: string): void {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  }

  function addRow(): void {
    setRows((rs) => [...rs, { id: newId('ivl_'), start: '', end: '' }]);
  }

  function removeRow(index: number): void {
    setRows((rs) => rs.filter((_, i) => i !== index));
  }

  function save(): void {
    setRowError(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setRowError(t('titleRequired'));
      return;
    }
    if (rows.length === 0) {
      setRowError(t('edit.intervalRequired'));
      return;
    }
    const wasActive = entry.stoppedAt === null;
    const intervals: TimeInterval[] = [];
    for (const [i, row] of rows.entries()) {
      const isLast = i === rows.length - 1;
      const start = fromLocalInputValue(row.start);
      if (Number.isNaN(start)) {
        setRowError(t('edit.startInvalid'));
        return;
      }
      let end: number | null;
      if (row.end === '') {
        if (!(isLast && wasActive)) {
          setRowError(t('edit.onlyLastOpen'));
          return;
        }
        end = null;
      } else {
        end = fromLocalInputValue(row.end);
        if (Number.isNaN(end)) {
          setRowError(t('edit.endInvalid'));
          return;
        }
        if (end < start) {
          setRowError(t('edit.endBeforeStart'));
          return;
        }
      }
      intervals.push({ start, end });
    }
    const last = intervals[intervals.length - 1];
    const stoppedAt = wasActive ? null : (last?.end ?? entry.stoppedAt);
    onSave({ ...entry, title: trimmedTitle, tag: tag.trim(), intervals, stoppedAt });
  }

  return (
    <div className="task-edit">
      <AutocompleteInput
        className="name-input"
        placeholder={t('titleLabel')}
        ariaLabel={t('titleLabel')}
        value={title}
        onChange={setTitle}
        options={titleOptions}
      />
      <AutocompleteInput
        className="name-input"
        placeholder={t('edit.tagPlaceholder')}
        ariaLabel={t('tagLabel')}
        value={tag}
        onChange={setTag}
        options={tagOptions}
      />
      <div className="task-intervals">
        {rows.map((row, i) => (
          <div key={row.id} className="task-interval-row">
            <input
              className="datetime-input"
              type="datetime-local"
              value={row.start}
              onChange={(e) => updateRow(i, 'start', e.target.value)}
            />
            <span className="dim">→</span>
            <input
              className="datetime-input"
              type="datetime-local"
              value={row.end}
              onChange={(e) => updateRow(i, 'end', e.target.value)}
            />
            {rows.length > 1 && (
              <button
                type="button"
                className="remove"
                onClick={() => removeRow(i)}
                aria-label={t('edit.removeInterval')}
                title={t('edit.removeInterval')}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={addRow}>
          {t('edit.addInterval')}
        </button>
      </div>
      {rowError && <p className="error">{rowError}</p>}
      <div className="row">
        <button type="button" className="primary" onClick={save}>
          {tc('save')}
        </button>
        <button type="button" onClick={onCancel}>
          {tc('cancel')}
        </button>
      </div>
    </div>
  );
}

/** One logged-task row: read view, or the inline editor when `isEditing`. */
export function TaskRow({
  entry,
  now,
  isEditing,
  titleOptions,
  tagOptions,
  onStartEdit,
  onCancelEdit,
  onSave,
  onDelete,
  onToggleImportant,
  runLabel,
  onRerun,
}: TaskRowProps): ReactElement {
  const t = useT('track');
  const tc = useT('common');
  const tagColors = useContext(TagColorsContext);
  if (isEditing) {
    return (
      <div className="task-row task-row-editing">
        <TaskEditForm
          entry={entry}
          titleOptions={titleOptions}
          tagOptions={tagOptions}
          onSave={onSave}
          onCancel={onCancelEdit}
        />
      </div>
    );
  }

  const running = isRunning(entry);
  const paused = isPaused(entry);
  return (
    <div className="task-row">
      <button
        type="button"
        className={entry.important ? 'star-toggle active' : 'star-toggle'}
        onClick={() => onToggleImportant(entry)}
        aria-pressed={entry.important === true}
        aria-label={entry.important ? t('unmarkImportant') : t('markImportant')}
        title={entry.important ? t('important') : t('markImportant')}
      >
        {entry.important ? '★' : '☆'}
      </button>
      {runLabel !== undefined ? (
        <span className="run-time" dir="ltr">
          {runLabel}
        </span>
      ) : (
        <>
          <span className={`task-tag ${tagColorClass(entry.tag, tagColors)}`} dir="auto">
            {entry.tag || t('untagged')}
          </span>
          <span className="task-title" dir="auto">
            {entry.title}
          </span>
        </>
      )}
      <span className="task-duration">
        <span dir="ltr">{formatDuration(entryDurationMs(entry, now))}</span>
        {running && <span className="task-state is-running">{t('running')}</span>}
        {paused && <span className="task-state is-paused">{t('paused')}</span>}
      </span>
      <span className="task-actions">
        {onRerun && !isActive(entry) && (
          <IconActionButton icon="↻" label={t('rerun')} onClick={() => onRerun(entry)} />
        )}
        <button type="button" onClick={() => onStartEdit(entry.id)}>
          {tc('edit')}
        </button>
        <button type="button" className="danger" onClick={() => onDelete(entry.id)}>
          {tc('delete')}
        </button>
      </span>
    </div>
  );
}
