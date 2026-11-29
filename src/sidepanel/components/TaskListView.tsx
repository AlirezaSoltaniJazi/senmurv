import type { ReactElement } from 'react';
import { dayKey as toDayKey } from '@/shared/tasks';
import type { DayBlocks } from '@/shared/tasks';
import type { TimeEntry } from '@/shared/types';
import { useI18n, useT } from '@/sidepanel/i18n';
import { TaskBlockView } from './TaskBlockView';

interface TaskListViewProps {
  days: DayBlocks[];
  now: number;
  expanded: Set<string>;
  editingId: string | null;
  /** Existing titles/tags for the inline editor's typeahead. */
  titleOptions: string[];
  tagOptions: string[];
  onToggleExpand: (key: string) => void;
  onRerun: (entry: TimeEntry) => void;
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSave: (entry: TimeEntry) => void;
  onDelete: (id: string) => void;
  onToggleImportant: (entry: TimeEntry) => void;
}

/** Translated compact duration ("1h 23m", "5m") — `formatDurationShort`'s display twin. */
function useShortDuration(): (ms: number) => string {
  const t = useT('track');
  return (ms) => {
    const totalMinutes = Math.floor(Math.max(0, ms) / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours > 0
      ? t('duration.hoursMinutes', { hours, minutes })
      : t('duration.minutes', { minutes });
  };
}

/** A compact day/cell total, e.g. "1h 23m" (left-to-right in every language). */
export function ShortDuration({ ms }: { ms: number }): ReactElement {
  const format = useShortDuration();
  return <span dir="ltr">{format(ms)}</span>;
}

interface DayGroupHeadProps {
  /** "YYYY-MM-DD" local day key. */
  dayKey: string;
  now: number;
  totalMs: number;
  mergedMs: number;
}

/** A day group's header: "Today" / "Yesterday" / a localized date, plus its totals. */
export function DayGroupHead({ dayKey, now, totalMs, mergedMs }: DayGroupHeadProps): ReactElement {
  const t = useT('track');
  const { intlLocale } = useI18n();
  const format = useShortDuration();
  const today = new Date(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  let label: string;
  if (dayKey === toDayKey(now)) label = t('day.today');
  else if (dayKey === toDayKey(yesterday.getTime())) label = t('day.yesterday');
  else {
    const [y, m, d] = dayKey.split('-').map(Number);
    label = new Intl.DateTimeFormat(intlLocale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(y!, m! - 1, d!));
  }
  return (
    <div className="day-group-head">
      <span className="day-label">{label}</span>
      <span
        className="day-total"
        title={t('day.totalTitle', { total: format(totalMs), net: format(mergedMs) })}
      >
        <ShortDuration ms={totalMs} />
        {mergedMs < totalMs && (
          <span className="day-total-net"> {t('day.net', { net: format(mergedMs) })}</span>
        )}
      </span>
    </div>
  );
}

/** Day-grouped list of logged tasks, each day showing its total time. */
export function TaskListView({
  days,
  now,
  expanded,
  editingId,
  titleOptions,
  tagOptions,
  onToggleExpand,
  onRerun,
  onStartEdit,
  onCancelEdit,
  onSave,
  onDelete,
  onToggleImportant,
}: TaskListViewProps): ReactElement {
  const t = useT('track');
  if (days.length === 0) {
    return <p className="hint">{t('list.empty')}</p>;
  }

  return (
    <div className="task-days">
      {days.map((day) => (
        <div key={day.key} className="day-group">
          <DayGroupHead dayKey={day.key} now={now} totalMs={day.totalMs} mergedMs={day.mergedMs} />
          <div className="task-list">
            {day.blocks.map((block) => (
              <TaskBlockView
                key={block.rootId}
                block={block}
                dayKey={day.key}
                now={now}
                expanded={expanded}
                editingId={editingId}
                titleOptions={titleOptions}
                tagOptions={tagOptions}
                onToggleExpand={onToggleExpand}
                onRerun={onRerun}
                onStartEdit={onStartEdit}
                onCancelEdit={onCancelEdit}
                onSave={onSave}
                onDelete={onDelete}
                onToggleImportant={onToggleImportant}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
