import { useContext, useMemo } from 'react';
import type { ReactElement } from 'react';
import { dayKey, tagColorClass } from '@/shared/tasks';
import type { DayBlocks, MonthGrid } from '@/shared/tasks';
import type { TimeEntry } from '@/shared/types';
import { useI18n, useT } from '@/sidepanel/i18n';
import { TagColorsContext } from './TagColorsContext';
import { TaskBlockView } from './TaskBlockView';
import { DayGroupHead, ShortDuration } from './TaskListView';

interface TaskCalendarViewProps {
  /** Distinct tags per "YYYY-MM-DD", precomputed once by the parent. */
  tagsPerDay: Map<string, string[]>;
  dayBlocks: DayBlocks[];
  grid: MonthGrid;
  totals: Map<string, number>;
  now: number;
  selectedDay: string | null;
  expanded: Set<string>;
  editingId: string | null;
  /** Existing titles/tags for the inline editor's typeahead. */
  titleOptions: string[];
  tagOptions: string[];
  onSelectDay: (key: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToggleExpand: (key: string) => void;
  onRerun: (entry: TimeEntry) => void;
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSave: (entry: TimeEntry) => void;
  onDelete: (id: string) => void;
  onToggleImportant: (entry: TimeEntry) => void;
}

// A known Monday (1 Jan 2024) — the grid is Monday-first, so headers are this + 0..6 days.
const FIRST_MONDAY = { year: 2024, month: 0, day: 1 } as const;
const MAX_CELL_DOTS = 4;

/** Month grid of per-day totals; clicking a day reveals that day's task list. */
export function TaskCalendarView({
  tagsPerDay,
  dayBlocks,
  grid,
  totals,
  now,
  selectedDay,
  expanded,
  editingId,
  titleOptions,
  tagOptions,
  onSelectDay,
  onPrevMonth,
  onNextMonth,
  onToggleExpand,
  onRerun,
  onStartEdit,
  onCancelEdit,
  onSave,
  onDelete,
  onToggleImportant,
}: TaskCalendarViewProps): ReactElement {
  const t = useT('track');
  const { intlLocale } = useI18n();
  const tagColors = useContext(TagColorsContext);
  const weekdayHeaders = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(intlLocale, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) =>
      fmt.format(new Date(FIRST_MONDAY.year, FIRST_MONDAY.month, FIRST_MONDAY.day + i))
    );
  }, [intlLocale]);
  const monthTitle = new Intl.DateTimeFormat(intlLocale, { month: 'long', year: 'numeric' }).format(
    new Date(grid.year, grid.month, 1)
  );
  const todayKey = dayKey(now);
  const cells = grid.weeks.flat();
  const selected = selectedDay ? dayBlocks.find((d) => d.key === selectedDay) : undefined;

  return (
    <div className="calendar">
      <div className="calendar-head">
        <button type="button" onClick={onPrevMonth} aria-label={t('calendar.prevMonth')}>
          ‹
        </button>
        <span className="calendar-month">{monthTitle}</span>
        <button type="button" onClick={onNextMonth} aria-label={t('calendar.nextMonth')}>
          ›
        </button>
      </div>

      <div className="calendar-weekdays">
        {weekdayHeaders.map((d, i) => (
          <span key={i} className="calendar-weekday">
            {d}
          </span>
        ))}
      </div>

      <div className="calendar-grid">
        {cells.map((cell) => {
          const total = totals.get(cell.key) ?? 0;
          const cellTags = tagsPerDay.get(cell.key) ?? [];
          const classes = ['calendar-cell'];
          if (!cell.inMonth) classes.push('other-month');
          if (cell.key === todayKey) classes.push('today');
          if (cell.key === selectedDay) classes.push('selected');
          return (
            <button
              type="button"
              key={cell.key}
              className={classes.join(' ')}
              onClick={() => onSelectDay(cell.key)}
            >
              <span className="calendar-daynum">{cell.date.getDate()}</span>
              {total > 0 && (
                <span className="calendar-total">
                  <ShortDuration ms={total} />
                </span>
              )}
              {cellTags.length > 0 && (
                <span className="calendar-dots">
                  {cellTags.slice(0, MAX_CELL_DOTS).map((tag) => (
                    <span key={tag} className={`tag-dot ${tagColorClass(tag, tagColors)}`} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {selectedDay && (
        <div className="day-group">
          <DayGroupHead
            dayKey={selectedDay}
            now={now}
            totalMs={selected?.totalMs ?? 0}
            mergedMs={selected?.mergedMs ?? 0}
          />
          {!selected || selected.blocks.length === 0 ? (
            <p className="hint">{t('calendar.empty')}</p>
          ) : (
            <div className="task-list">
              {selected.blocks.map((block) => (
                <TaskBlockView
                  key={block.rootId}
                  block={block}
                  dayKey={selectedDay}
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
          )}
        </div>
      )}
    </div>
  );
}
