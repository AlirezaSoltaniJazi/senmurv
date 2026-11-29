import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import {
  checklistProgress,
  daysUntil,
  deadlineStatusFromDays,
  isComplete,
  progressBar,
} from '@/shared/checklists';
import {
  entryDurationMs,
  formatDuration,
  fromLocalInputValue,
  toLocalInputValue,
} from '@/shared/tasks';
import type { Checklist, Subtask, TimeEntry } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';
import type { TFunction } from '@/sidepanel/i18n';

interface ChecklistCardProps {
  list: Checklist;
  now: number;
  /** The active Track timer started from this task, or null. */
  trackingEntry: TimeEntry | null;
  /** Look up the active timer tracking a given subtask, or null. */
  subTrackingFor: (subtaskId: string) => TimeEntry | null;
  isExpanded: boolean;
  isEditing: boolean;
  onToggleExpand: (id: string) => void;
  onToggleParent: (list: Checklist) => void;
  onToggleImportant: (list: Checklist) => void;
  onToggleSubtask: (list: Checklist, subtaskId: string) => void;
  onAddSubtask: (list: Checklist, title: string) => void;
  onRenameSubtask: (list: Checklist, subtaskId: string, title: string) => void;
  onDeleteSubtask: (list: Checklist, subtaskId: string) => void;
  onStartTracking: () => void;
  onStartSubtaskTracking: (list: Checklist, subtask: Subtask) => void;
  onStopTracking: (entry: TimeEntry) => void;
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (list: Checklist) => void;
  onDelete: (id: string) => void;
}

interface EditFormProps {
  list: Checklist;
  onSave: (list: Checklist) => void;
  onCancel: () => void;
}

/** Remaining-time badge text — the translated twin of `deadlineLabelFromDays`. */
function deadlineText(t: TFunction<'tasks'>, days: number): string {
  if (days < 0) return t('deadline.overdue', { count: -days });
  if (days === 0) return t('deadline.today');
  if (days === 1) return t('deadline.tomorrow');
  return t('deadline.daysLeft', { count: days });
}

/** Inline editor for a task's title + deadline (mounted only while editing). */
function ChecklistEditForm({ list, onSave, onCancel }: EditFormProps): ReactElement {
  const t = useT('tasks');
  const tc = useT('common');
  const [title, setTitle] = useState(list.title);
  const [deadline, setDeadline] = useState(
    list.deadline !== null ? toLocalInputValue(list.deadline) : ''
  );
  const [error, setError] = useState<string | null>(null);

  function save(): void {
    setError(null);
    const trimmed = title.trim();
    if (!trimmed) {
      setError(t('titleRequired'));
      return;
    }
    let nextDeadline: number | null = null;
    if (deadline !== '') {
      const parsed = fromLocalInputValue(deadline);
      if (Number.isNaN(parsed)) {
        setError(t('deadlineInvalid'));
        return;
      }
      nextDeadline = parsed;
    }
    onSave({ ...list, title: trimmed, deadline: nextDeadline });
  }

  return (
    <div className="checklist-edit">
      <input
        className="name-input"
        placeholder={t('titlePlaceholder')}
        aria-label={t('titlePlaceholder')}
        dir="auto"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label className="setting-label">{t('deadlineLabel')}</label>
      <input
        className="datetime-input"
        type="datetime-local"
        value={deadline}
        onChange={(e) => setDeadline(e.target.value)}
      />
      {error && <p className="error">{error}</p>}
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

/** One "my task": parent checkbox + progress + deadline, with a subtask list when expanded. */
export function ChecklistCard({
  list,
  now,
  trackingEntry,
  subTrackingFor,
  isExpanded,
  isEditing,
  onToggleExpand,
  onToggleParent,
  onToggleImportant,
  onToggleSubtask,
  onAddSubtask,
  onRenameSubtask,
  onDeleteSubtask,
  onStartTracking,
  onStartSubtaskTracking,
  onStopTracking,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
}: ChecklistCardProps): ReactElement {
  const t = useT('tasks');
  const tc = useT('common');
  const [newSubtask, setNewSubtask] = useState('');
  // Inline subtask rename — same shape as the Accounts tab's group rename:
  // click "Rename", an input replaces the label, Enter/blur saves, Escape cancels.
  const [renamingSubtaskId, setRenamingSubtaskId] = useState<string | null>(null);
  const [renameSubtaskValue, setRenameSubtaskValue] = useState('');
  const parentRef = useRef<HTMLInputElement>(null);
  const progress = checklistProgress(list);
  const complete = isComplete(list);

  // Reflect partial completion as an indeterminate parent checkbox.
  useEffect(() => {
    if (parentRef.current) parentRef.current.indeterminate = progress.done > 0 && !complete;
  });

  if (isEditing) {
    return (
      <div className="checklist-card">
        <ChecklistEditForm list={list} onSave={onSaveEdit} onCancel={onCancelEdit} />
      </div>
    );
  }

  const { filled, empty } = progressBar(progress.percent);
  // Computed once and shared by the status badge's colour and its label,
  // instead of each independently re-deriving it from list.deadline/now.
  const days = list.deadline === null ? null : daysUntil(list.deadline, now);
  const status = deadlineStatusFromDays(days);

  function addSubtask(): void {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    onAddSubtask(list, trimmed);
    setNewSubtask('');
  }

  function startRenameSubtask(s: Subtask): void {
    setRenamingSubtaskId(s.id);
    setRenameSubtaskValue(s.title);
  }

  function saveRenameSubtask(subtaskId: string): void {
    const title = renameSubtaskValue.trim();
    setRenamingSubtaskId(null);
    if (!title) return;
    onRenameSubtask(list, subtaskId, title);
  }

  return (
    <div className="checklist-card">
      <div className="checklist-head">
        <input
          ref={parentRef}
          type="checkbox"
          checked={complete}
          onChange={() => onToggleParent(list)}
          aria-label={complete ? t('markIncomplete') : t('markComplete')}
        />
        <button
          type="button"
          className="expand-toggle"
          onClick={() => onToggleExpand(list.id)}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? t('collapseSubtasks') : t('expandSubtasks')}
        >
          {isExpanded ? '▾' : '▸'}
        </button>
        <button
          type="button"
          className={list.important ? 'star-toggle active' : 'star-toggle'}
          onClick={() => onToggleImportant(list)}
          aria-pressed={list.important === true}
          aria-label={list.important ? t('unmarkImportant') : t('markImportant')}
          title={list.important ? t('important') : t('markImportant')}
        >
          {list.important ? '★' : '☆'}
        </button>
        <span className={complete ? 'checklist-title done' : 'checklist-title'} dir="auto">
          {list.title}
        </span>
        {days !== null && (
          <span className={`deadline-badge is-${status}`}>{deadlineText(t, days)}</span>
        )}
        <span className="task-actions">
          <button type="button" onClick={() => onStartEdit(list.id)}>
            {tc('edit')}
          </button>
          <button type="button" className="danger" onClick={() => onDelete(list.id)}>
            {tc('delete')}
          </button>
        </span>
      </div>

      <div className="checklist-progress">
        <span className="bar">
          <span className="bar-fill">{'▓'.repeat(filled)}</span>
          <span className="bar-empty">{'░'.repeat(empty)}</span>
        </span>
        <span className="progress-pct" dir="ltr">
          {progress.percent}% · {progress.done}/{progress.total}
        </span>
        <span className="track-control">
          {trackingEntry ? (
            <>
              <span className="running-elapsed" dir="ltr">
                {formatDuration(entryDurationMs(trackingEntry, now))}
              </span>
              <button
                type="button"
                className="danger"
                onClick={() => onStopTracking(trackingEntry)}
              >
                {t('stop')}
              </button>
            </>
          ) : complete ? null : (
            <button type="button" className="primary" onClick={onStartTracking}>
              {t('start')}
            </button>
          )}
        </span>
      </div>

      {isExpanded && (
        <div className="subtask-area">
          <ul className="subtask-list">
            {list.subtasks.length === 0 && <li className="hint">{t('noSubtasks')}</li>}
            {list.subtasks.map((s) => {
              const subEntry = subTrackingFor(s.id);
              return (
                <li key={s.id} className="subtask-row">
                  <input
                    type="checkbox"
                    checked={s.done}
                    onChange={() => onToggleSubtask(list, s.id)}
                    aria-label={s.title}
                  />
                  {renamingSubtaskId === s.id ? (
                    <input
                      className="name-input subtask-rename"
                      autoFocus
                      aria-label={t('renameSubtask')}
                      dir="auto"
                      value={renameSubtaskValue}
                      onChange={(e) => setRenameSubtaskValue(e.target.value)}
                      onBlur={() => saveRenameSubtask(s.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveRenameSubtask(s.id);
                        else if (e.key === 'Escape') setRenamingSubtaskId(null);
                      }}
                    />
                  ) : (
                    <span className={s.done ? 'subtask-title done' : 'subtask-title'} dir="auto">
                      {s.title}
                    </span>
                  )}
                  {renamingSubtaskId !== s.id && (
                    <button
                      type="button"
                      onClick={() => startRenameSubtask(s)}
                      aria-label={t('renameSubtask')}
                      title={t('renameSubtask')}
                    >
                      ✎
                    </button>
                  )}
                  <span className="track-control">
                    {subEntry ? (
                      <>
                        <span className="running-elapsed" dir="ltr">
                          {formatDuration(entryDurationMs(subEntry, now))}
                        </span>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => onStopTracking(subEntry)}
                        >
                          {t('stop')}
                        </button>
                      </>
                    ) : s.done ? null : (
                      <button
                        type="button"
                        className="primary"
                        onClick={() => onStartSubtaskTracking(list, s)}
                      >
                        {t('start')}
                      </button>
                    )}
                  </span>
                  <button
                    type="button"
                    className="remove"
                    onClick={() => onDeleteSubtask(list, s.id)}
                    aria-label={t('deleteSubtask')}
                    title={t('deleteSubtask')}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="row">
            <input
              className="name-input tag-input"
              placeholder={t('addSubtaskPlaceholder')}
              aria-label={t('addSubtaskPlaceholder')}
              dir="auto"
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addSubtask();
              }}
            />
            <button type="button" onClick={addSubtask}>
              {tc('add')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
