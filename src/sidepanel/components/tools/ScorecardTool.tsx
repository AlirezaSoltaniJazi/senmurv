import { Fragment, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { MESSAGE_TYPES } from '@/shared/constants';
import { sendRuntimeMessage } from '@/shared/messages';
import {
  addCategory,
  CATEGORY_MAX_UPPER,
  CATEGORY_MAX_MIN,
  categoriesFromStarter,
  clampCategoryMax,
  clampScore,
  formatScorecardText,
  groupScorecardsByTemplate,
  newScorecard,
  newScorecardTemplate,
  removeCategory,
  STARTER_TEMPLATES,
  totalMax,
  totalScore,
  updateCategory,
} from '@/shared/tools/scorecard';
import type { Scorecard, ScorecardCategory, ScorecardTemplate } from '@/shared/tools/scorecard';
import type { Result } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

export function ScorecardTool(): ReactElement {
  const t = useT('tool-scorecard');
  const tc = useT('common');
  const [categories, setCategories] = useState<ScorecardCategory[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  // The saved scorecard currently loaded into the working area, or null when
  // the working area is a fresh/unsaved one.
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [saved, setSaved] = useState<Scorecard[]>([]);
  const [templates, setTemplates] = useState<ScorecardTemplate[]>([]);
  // The template the working categories came from (so a saved scorecard links
  // back to it, "Update template" has something to update, and it carries
  // over through "New" to the next candidate under the same rubric).
  const [loadedTemplateId, setLoadedTemplateId] = useState<string | null>(null);
  const [loadedTemplateName, setLoadedTemplateName] = useState<string | null>(null);
  // null = the "+ Save as template" button; a string = the naming input is open.
  const [savingTemplateName, setSavingTemplateName] = useState<string | null>(null);
  const [starterKey, setStarterKey] = useState(STARTER_TEMPLATES[0]?.key ?? '');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await sendRuntimeMessage<Result<Scorecard[]>>({
        type: MESSAGE_TYPES.GET_SCORECARDS,
      });
      if (res.ok) setSaved(res.value);
    })();
    void (async () => {
      const res = await sendRuntimeMessage<Result<ScorecardTemplate[]>>({
        type: MESSAGE_TYPES.GET_SCORECARD_TEMPLATES,
      });
      if (res.ok) setTemplates(res.value);
    })();
  }, []);

  const total = totalScore(categories, scores);
  const max = totalMax(categories);
  const reportText = formatScorecardText(categories, scores, name, loadedTemplateName ?? '', {
    template: (templateName) => t('report.template', { name: templateName }),
    total: (score, maxScore) => t('report.total', { score, max: maxScore }),
  });
  const groups = groupScorecardsByTemplate(saved);

  function setScore(categoryId: string, raw: string, categoryMax: number): void {
    const n = clampScore(Number(raw), categoryMax);
    setScores((prev) => ({ ...prev, [categoryId]: n }));
  }

  function changeCategoryMax(index: number, categoryId: string, raw: string): void {
    const n = clampCategoryMax(Number(raw));
    setCategories((prev) => updateCategory(prev, index, { max: n }));
    // Re-clamp this category's existing score to the new max.
    setScores((prev) => ({ ...prev, [categoryId]: clampScore(prev[categoryId] ?? 0, n) }));
  }

  // Keep the current categories (and template link) but clear the
  // per-evaluation state, so the next candidate reuses the same rubric.
  function startNew(): void {
    setScores({});
    setName('');
    setWorkingId(null);
    setStatus(null);
    setError(null);
  }

  function clearCategories(): void {
    setCategories([]);
    setScores({});
    setName('');
    setWorkingId(null);
    setLoadedTemplateId(null);
    setLoadedTemplateName(null);
    setSavingTemplateName(null);
    setStatus(null);
    setError(null);
  }

  /** Load a saved template's categories only — a fresh start for a new evaluation. */
  function loadTemplate(template: ScorecardTemplate): void {
    setCategories(template.categories);
    setScores({});
    setName('');
    setWorkingId(null);
    setLoadedTemplateId(template.id);
    setLoadedTemplateName(template.name);
    setError(null);
    setStatus(t('status.loadedTemplate', { name: template.name }));
  }

  /** Generate + save a built-in starter rubric, then load it as the working template. */
  async function generateStarterTemplate(): Promise<void> {
    const starter = STARTER_TEMPLATES.find((s) => s.key === starterKey);
    if (!starter) return;
    setError(null);
    const cats = categoriesFromStarter(starter);
    // The generated template is the user's own data from here on, so it is named
    // in the UI language at creation (and freely renamable after).
    const starterLabel = t.dyn(`starter.${starter.key}`);
    const template = newScorecardTemplate(starterLabel, cats, nowMs());
    const res = await sendRuntimeMessage<Result<ScorecardTemplate[]>>({
      type: MESSAGE_TYPES.SAVE_SCORECARD_TEMPLATE,
      payload: { template },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTemplates(res.value);
    setCategories(cats);
    setScores({});
    setName('');
    setWorkingId(null);
    setLoadedTemplateId(template.id);
    setLoadedTemplateName(template.name);
    setStatus(t('status.generated', { name: starterLabel }));
  }

  /**
   * Save the working categories as a template. `categoriesToSave` is passed
   * explicitly (not read off `categories` state) so a caller that just set
   * new categories via `setCategories` doesn't race React's state batching.
   */
  async function saveTemplate(
    templateName: string,
    categoriesToSave: ScorecardCategory[],
    asNew: boolean
  ): Promise<void> {
    const trimmed = templateName.trim();
    if (trimmed === '') {
      setError(t('error.nameTemplate'));
      return;
    }
    if (categoriesToSave.length === 0) {
      setError(t('error.noCategories'));
      return;
    }
    setError(null);
    const existing =
      !asNew && loadedTemplateId !== null
        ? templates.find((tpl) => tpl.id === loadedTemplateId)
        : undefined;
    const template: ScorecardTemplate = existing
      ? { ...existing, name: trimmed, categories: categoriesToSave, updatedAt: nowMs() }
      : newScorecardTemplate(trimmed, categoriesToSave, nowMs());
    const res = await sendRuntimeMessage<Result<ScorecardTemplate[]>>({
      type: MESSAGE_TYPES.SAVE_SCORECARD_TEMPLATE,
      payload: { template },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTemplates(res.value);
    setLoadedTemplateId(template.id);
    setLoadedTemplateName(template.name);
    setSavingTemplateName(null);
    setStatus(t(existing ? 'status.updatedTemplate' : 'status.savedTemplate', { name: trimmed }));
  }

  async function removeTemplate(template: ScorecardTemplate): Promise<void> {
    if (!window.confirm(t('confirmDeleteTemplate', { name: template.name }))) {
      return;
    }
    const res = await sendRuntimeMessage<Result<ScorecardTemplate[]>>({
      type: MESSAGE_TYPES.DELETE_SCORECARD_TEMPLATE,
      payload: { id: template.id },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTemplates(res.value);
    if (loadedTemplateId === template.id) setLoadedTemplateId(null);
  }

  function loadScorecard(sc: Scorecard): void {
    setCategories(sc.categories);
    setScores(sc.scores);
    setName(sc.name);
    setWorkingId(sc.id);
    setLoadedTemplateId(sc.templateId ?? null);
    setLoadedTemplateName(sc.templateName ?? null);
    setError(null);
    setStatus(t('status.loaded', { name: sc.name }));
  }

  async function save(asNew: boolean): Promise<void> {
    const trimmed = name.trim();
    if (trimmed === '') {
      setError(t('error.nameScorecard'));
      return;
    }
    setError(null);
    const existing =
      !asNew && workingId !== null ? saved.find((s) => s.id === workingId) : undefined;
    const scorecard: Scorecard = existing
      ? { ...existing, name: trimmed, categories, scores, updatedAt: nowMs() }
      : newScorecard(
          trimmed,
          categories,
          scores,
          nowMs(),
          loadedTemplateId ?? undefined,
          loadedTemplateName ?? undefined
        );
    const res = await sendRuntimeMessage<Result<Scorecard[]>>({
      type: MESSAGE_TYPES.SAVE_SCORECARD,
      payload: { scorecard },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSaved(res.value);
    setWorkingId(scorecard.id);
    setStatus(t('status.saved', { name: trimmed }));
  }

  async function removeScorecard(sc: Scorecard): Promise<void> {
    if (!window.confirm(t('confirmDeleteScorecard', { name: sc.name }))) return;
    const res = await sendRuntimeMessage<Result<Scorecard[]>>({
      type: MESSAGE_TYPES.DELETE_SCORECARD,
      payload: { id: sc.id },
    });
    if (res.ok) {
      setSaved(res.value);
      if (workingId === sc.id) setWorkingId(null);
    } else {
      setError(res.error);
    }
  }

  return (
    <>
      <p className="hint">
        {t('intro', { add: t('addCategory'), save: tc('save'), new: t('new') })}
      </p>

      <div className="row">
        <select
          aria-label={t('starterAria')}
          value={starterKey}
          onChange={(e) => setStarterKey(e.target.value)}
        >
          {STARTER_TEMPLATES.map((s) => (
            <option key={s.key} value={s.key}>
              {t.dyn(`starter.${s.key}`)}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void generateStarterTemplate()}
          title={t('generateTitle')}
        >
          {t('generate')}
        </button>
      </div>

      {templates.length > 0 && (
        <>
          <h3 className="section-title">{t('templates')}</h3>
          <div className="chips">
            {templates.map((tpl) => (
              <Fragment key={tpl.id}>
                <button
                  type="button"
                  className={loadedTemplateId === tpl.id ? 'chip active' : 'chip'}
                  dir="auto"
                  title={t('loadTemplateTitle', {
                    name: tpl.name,
                    count: tpl.categories.length,
                  })}
                  onClick={() => loadTemplate(tpl)}
                >
                  {tpl.name}
                </button>
                <button
                  type="button"
                  className="chip danger"
                  title={t('deleteTemplateTitle', { name: tpl.name })}
                  aria-label={t('deleteTemplateAria', { name: tpl.name })}
                  onClick={() => void removeTemplate(tpl)}
                >
                  ✕
                </button>
              </Fragment>
            ))}
          </div>
        </>
      )}

      <input
        className="name-input"
        dir="auto"
        placeholder={t('namePlaceholder')}
        aria-label={t('nameAria')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      {categories.length === 0 && (
        <p className="hint dim">{t('noCategories', { add: t('addCategory') })}</p>
      )}

      <ul className="kv-list">
        {categories.map((c, i) => (
          <li key={c.id} className="kv-row">
            <div className="kv-head">
              <input
                className="name-input sc-name"
                dir="auto"
                placeholder={t('categoryPlaceholder')}
                aria-label={t('categoryNameAria', { n: i + 1 })}
                value={c.name}
                onChange={(e) =>
                  setCategories((prev) => updateCategory(prev, i, { name: e.target.value }))
                }
              />
              <input
                className="name-input sc-score"
                type="number"
                min={0}
                max={c.max}
                aria-label={t('scoreAria', { category: c.name || t('categoryN', { n: i + 1 }) })}
                value={scores[c.id] ?? 0}
                onChange={(e) => setScore(c.id, e.target.value, c.max)}
              />
              <span className="sc-slash">/</span>
              <input
                className="name-input sc-max"
                type="number"
                min={CATEGORY_MAX_MIN}
                max={CATEGORY_MAX_UPPER}
                aria-label={t('maxScoreAria', {
                  category: c.name || t('categoryN', { n: i + 1 }),
                })}
                value={c.max}
                onChange={(e) => changeCategoryMax(i, c.id, e.target.value)}
              />
              <span className="kv-actions">
                <button
                  type="button"
                  className="danger"
                  title={t('removeCategory')}
                  aria-label={t('removeCategoryAria', { n: i + 1 })}
                  onClick={() => setCategories((prev) => removeCategory(prev, i))}
                >
                  ✕
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="row">
        <button type="button" onClick={() => setCategories((prev) => addCategory(prev))}>
          {t('addCategory')}
        </button>
        <button
          type="button"
          onClick={clearCategories}
          disabled={categories.length === 0}
          title={t('clearCategoriesTitle')}
        >
          {t('clearCategories')}
        </button>
      </div>

      <div className="row">
        {loadedTemplateId !== null && (
          <button
            type="button"
            disabled={categories.length === 0}
            onClick={() => void saveTemplate(loadedTemplateName ?? '', categories, false)}
            title={t('updateTemplateTitle', { name: loadedTemplateName ?? '' })}
          >
            {t('updateTemplate')}
          </button>
        )}
        {savingTemplateName === null ? (
          <button
            type="button"
            onClick={() => setSavingTemplateName('')}
            disabled={categories.length === 0}
            title={t('saveTemplateTitle')}
          >
            {loadedTemplateId === null ? t('saveAsTemplate') : t('saveAsNewTemplate')}
          </button>
        ) : (
          <>
            <input
              className="name-input"
              dir="auto"
              placeholder={t('templateNamePlaceholder')}
              aria-label={t('templateNameAria')}
              autoFocus
              value={savingTemplateName}
              onChange={(e) => setSavingTemplateName(e.target.value)}
            />
            <button
              type="button"
              className="primary"
              onClick={() => void saveTemplate(savingTemplateName, categories, true)}
            >
              {tc('save')}
            </button>
            <button type="button" onClick={() => setSavingTemplateName(null)}>
              {tc('cancel')}
            </button>
          </>
        )}
      </div>

      <div className="row">
        <strong>{t('total', { score: total, max })}</strong>
        <button type="button" className="primary" onClick={() => void save(false)}>
          {workingId === null ? tc('save') : t('update')}
        </button>
        {workingId !== null && (
          <button type="button" onClick={() => void save(true)}>
            {t('saveAsNew')}
          </button>
        )}
        <button type="button" onClick={startNew}>
          {t('new')}
        </button>
      </div>

      {status !== null && <p className="status">{status}</p>}
      {error !== null && <p className="error">{error}</p>}

      {categories.length > 0 && (
        <div className="snippet-row">
          <div className="snippet-head">
            <span className="snippet-fw">{t('report')}</span>
            <CopyButton text={reportText} />
          </div>
          <code className="snippet-code" dir="auto">
            {reportText}
          </code>
        </div>
      )}

      {groups.length > 0 && (
        <>
          <h3 className="section-title">{t('savedScorecards')}</h3>
          {groups.map((group) => (
            <div key={group.templateName ?? '__none__'}>
              <p className="hint dim">
                {group.templateName === null
                  ? t('noTemplateGroup')
                  : t('underTemplate', { name: group.templateName })}
              </p>
              <div className="chips">
                {group.scorecards.map((sc) => (
                  <Fragment key={sc.id}>
                    <button
                      type="button"
                      className={workingId === sc.id ? 'chip active' : 'chip'}
                      dir="auto"
                      title={t('loadTitle', { name: sc.name })}
                      onClick={() => loadScorecard(sc)}
                    >
                      {sc.name} — {totalScore(sc.categories, sc.scores)}/{totalMax(sc.categories)}
                    </button>
                    <button
                      type="button"
                      className="chip danger"
                      title={t('deleteTitle', { name: sc.name })}
                      aria-label={t('deleteScorecardAria', { name: sc.name })}
                      onClick={() => void removeScorecard(sc)}
                    >
                      ✕
                    </button>
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </>
  );
}
