import { useState } from 'react';
import type { ReactElement } from 'react';
import {
  buildTrackReport,
  entriesDateSpan,
  entriesInRange,
  renderReport,
  reportFilename,
  reportMimeType,
} from '@/shared/report';
import type { ReportFormat } from '@/shared/report';
import { dayKey } from '@/shared/tasks';
import type { TimeEntry } from '@/shared/types';
import { useT } from '@/sidepanel/i18n';

interface Props {
  entries: TimeEntry[];
}

type Preset = 'today' | 'week' | 'month' | 'all';

const FORMATS = [
  { id: 'txt', labelKey: 'export.formatTxt' },
  { id: 'csv', labelKey: 'export.formatCsv' },
  { id: 'json', labelKey: 'export.formatJson' },
] as const satisfies readonly { id: ReportFormat; labelKey: string }[];

/** Current epoch ms — wrapped so clock reads stay out of render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

/** ISO timestamp for the report header. */
function nowIso(): string {
  return new Date().toISOString();
}

/** Export a Track report over a chosen date range as a .txt, .csv, or .json file. */
export function TrackExport({ entries }: Props): ReactElement {
  const t = useT('track');
  const [from, setFrom] = useState(() => dayKey(nowMs()));
  const [to, setTo] = useState(() => dayKey(nowMs()));
  const [format, setFormat] = useState<ReportFormat>('txt');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function resetMessages(): void {
    setStatus(null);
    setError(null);
  }

  // Presets read a fresh clock each time so "Today"/ranges stay correct even if the
  // panel was opened before midnight (the parent only ticks its clock while running).
  function applyPreset(preset: Preset): void {
    resetMessages();
    const today = dayKey(nowMs());
    if (preset === 'today') {
      setFrom(today);
      setTo(today);
      return;
    }
    if (preset === 'week') {
      const start = new Date(nowMs());
      start.setDate(start.getDate() - 6);
      setFrom(dayKey(start.getTime()));
      setTo(today);
      return;
    }
    if (preset === 'month') {
      const d = new Date(nowMs());
      setFrom(dayKey(new Date(d.getFullYear(), d.getMonth(), 1).getTime()));
      setTo(today);
      return;
    }
    // 'all' — span the earliest and latest days that have entries.
    const span = entriesDateSpan(entries, today);
    setFrom(span.from);
    setTo(span.to);
  }

  function doExport(): void {
    resetMessages();
    if (!from || !to) {
      setError(t('export.pickDates'));
      return;
    }
    if (entriesInRange(entries, from, to).length === 0) {
      setError(t('export.noTasks'));
      return;
    }
    const report = buildTrackReport(entries, from, to, nowMs(), nowIso());
    const blob = new Blob([renderReport(report, format)], { type: reportMimeType(format) });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = reportFilename(report.from, report.to, format);
    a.click();
    URL.revokeObjectURL(url);
    setStatus(
      t('export.done', {
        count: report.taskCount,
        days: t('export.days', { count: report.days.length }),
      })
    );
  }

  return (
    <details className="export-panel">
      <summary>{t('export.summary')}</summary>
      <div className="export-body">
        <div className="row">
          <label className="export-field">
            <span className="field-label">{t('export.from')}</span>
            <input
              type="date"
              className="datetime-input"
              value={from}
              max={to}
              onChange={(e) => {
                resetMessages();
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className="export-field">
            <span className="field-label">{t('export.to')}</span>
            <input
              type="date"
              className="datetime-input"
              value={to}
              min={from}
              onChange={(e) => {
                resetMessages();
                setTo(e.target.value);
              }}
            />
          </label>
        </div>
        <div className="chips">
          <button type="button" className="chip" onClick={() => applyPreset('today')}>
            {t('export.today')}
          </button>
          <button type="button" className="chip" onClick={() => applyPreset('week')}>
            {t('export.last7Days')}
          </button>
          <button type="button" className="chip" onClick={() => applyPreset('month')}>
            {t('export.thisMonth')}
          </button>
          <button type="button" className="chip" onClick={() => applyPreset('all')}>
            {t('export.all')}
          </button>
        </div>
        <div className="row">
          <select
            className="export-format"
            value={format}
            onChange={(e) => {
              resetMessages();
              setFormat(e.target.value as ReportFormat);
            }}
            aria-label={t('export.formatLabel')}
          >
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {t(f.labelKey)}
              </option>
            ))}
          </select>
          <button type="button" className="primary" onClick={doExport}>
            {t('export.button')}
          </button>
        </div>
        {status && <p className="status">{status}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </details>
  );
}
