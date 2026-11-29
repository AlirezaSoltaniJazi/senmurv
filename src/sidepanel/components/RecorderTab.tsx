import { useEffect, useRef, useState } from 'react';
import type { Dispatch, ReactElement, SetStateAction } from 'react';
import { browser } from '@/shared/browser-api';
import {
  DEFAULT_LOCALE,
  FRAMEWORK_LABELS,
  FRAMEWORKS,
  MESSAGE_TYPES,
  SUPPORTED_LOCALES,
} from '@/shared/constants';
import { ensureFaker, getFaker } from '@/shared/faker-data';
import {
  buildInstruction,
  buildScript,
  defaultGenerator,
  FIELD_TYPES,
  generatorsFor,
} from '@/shared/generators';
import type { PersonName } from '@/shared/generators';
import { localeCountryName } from '@/shared/i18n/country-names';
import { isRuntimeMessage, sendRuntimeMessage } from '@/shared/messages';
import { FLOW_PAGE_KEYS, RECORDING_PAGE_KEYS } from '@/shared/page-text';
import { uniqueName } from '@/shared/script-io';
import { configForRegion, findRegion, REGIONS } from '@/shared/tools/region';
import {
  buildLocalePool,
  buildWorkflowScript,
  fieldToStep,
  moveStepRelative,
  newStep,
  STEP_KINDS,
} from '@/shared/workflow';
import type { RecorderSeed, SelectMode, StepKind, WorkflowStep } from '@/shared/workflow';
import { buildSpec, specFilename } from '@/shared/tools/spec-codegen';
import type {
  FieldType,
  Framework,
  GeneratorId,
  Locale,
  PickedField,
  Result,
  SavedScript,
} from '@/shared/types';
import { useRegionPresetLabel } from '@/sidepanel/region-label';
import { useI18n, useT } from '@/sidepanel/i18n';
import { usePageText } from '@/sidepanel/page-text';
import { newId } from '@/utils/id';
import { CopyButton } from './CopyButton';
import { IconActionButton } from './IconActionButton';

interface Props {
  seed: RecorderSeed | null;
  onSeedConsumed: () => void;
  /** Steps are held in App so they survive switching tabs (this tab unmounts). */
  steps: WorkflowStep[];
  setSteps: Dispatch<SetStateAction<WorkflowStep[]>>;
  /** Seconds the run popup lingers before auto-closing (baked into built flows). */
  hudSeconds: number;
  /** Seconds a step waits for its element before giving up (baked into built flows). */
  findTimeoutSeconds: number;
}

type PickTarget = { mode: 'step'; id: string } | { mode: 'adhoc' } | null;

const TARGET_KINDS: StepKind[] = ['fill', 'select', 'check', 'radio', 'clickEl', 'waitEl'];

/** Parse a Number field's digit-count genArg (`"dMIN-MAX"`), else sensible defaults. */
function parseDigits(genArg: string | undefined): { min: number; max: number } {
  const m = /^d(\d+)-(\d+)$/.exec(genArg ?? '');
  return m ? { min: Number(m[1]), max: Number(m[2]) } : { min: 1, max: 5 };
}

/**
 * Per-field generator argument controls: digit-count inputs for Number, and
 * "Sync FName / Sync LName" toggles for Email (which make the email match the
 * flow's name fields). Shared by the step editor and the Ad-hoc field editor.
 */
function GenArgControls({
  generator,
  genArg,
  onChange,
}: {
  generator: GeneratorId;
  genArg: string | undefined;
  onChange: (genArg: string) => void;
}): ReactElement | null {
  const t = useT('recorder');
  if (generator === 'number') {
    const { min, max } = parseDigits(genArg);
    const set = (nextMin: number, nextMax: number): void => {
      const lo = Math.max(1, Math.round(nextMin) || 1);
      const hi = Math.max(lo, Math.round(nextMax) || lo);
      onChange(`d${lo}-${hi}`);
    };
    return (
      <span className="genarg" title={t('genArg.digitsTitle')}>
        <span className="field-label">{t('genArg.digits')}</span>
        <input
          type="number"
          min={1}
          aria-label={t('genArg.minDigits')}
          className="genarg-num"
          value={min}
          onChange={(e) => set(Number(e.target.value), max)}
        />
        <span className="dim">–</span>
        <input
          type="number"
          min={1}
          aria-label={t('genArg.maxDigits')}
          className="genarg-num"
          value={max}
          onChange={(e) => set(min, Number(e.target.value))}
        />
      </span>
    );
  }
  if (generator === 'email') {
    const arg = genArg ?? '';
    const hasF = arg.includes('f');
    const hasL = arg.includes('l');
    const set = (f: boolean, l: boolean): void => onChange(`${f ? 'f' : ''}${l ? 'l' : ''}`);
    return (
      <span className="genarg genarg-sync">
        <label className="checkbox-inline" title={t('genArg.syncFirstTitle')}>
          <input type="checkbox" checked={hasF} onChange={(e) => set(e.target.checked, hasL)} />
          {t('genArg.syncFirst')}
        </label>
        <label className="checkbox-inline" title={t('genArg.syncLastTitle')}>
          <input type="checkbox" checked={hasL} onChange={(e) => set(hasF, e.target.checked)} />
          {t('genArg.syncLast')}
        </label>
      </span>
    );
  }
  return null;
}

/** Current epoch ms — wrapped so clock reads stay outside render-purity analysis. */
function nowMs(): number {
  return Date.now();
}

export function RecorderTab({
  seed,
  onSeedConsumed,
  steps,
  setSteps,
  hudSeconds,
  findTimeoutSeconds,
}: Props): ReactElement {
  const t = useT('recorder');
  const regionLabel = useRegionPresetLabel();
  const tc = useT('common');
  const { language, dir, intlLocale } = useI18n();
  // The in-page recording badge and the flow HUD / step errors, in the UI language.
  const recordingText = usePageText(RECORDING_PAGE_KEYS);
  const flowText = usePageText(FLOW_PAGE_KEYS);
  const [picking, setPicking] = useState(false);
  const [recording, setRecording] = useState(false);
  // A flow run is fire-and-forget (RUN_SCRIPT returns before the flow finishes),
  // so this just gates the Stop button; the user clears it via Stop.
  const [running, setRunning] = useState(false);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [regionId, setRegionId] = useState<string>('none');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adhocOpen, setAdhocOpen] = useState(false);
  const [adhocFields, setAdhocFields] = useState<PickedField[]>([]);
  const [pickMode, setPickMode] = useState<'step' | 'adhoc' | null>(null);
  // Name for "Save to Scripts" — pre-filled when opened via Scripts → Customize.
  const [flowName, setFlowName] = useState('');
  // Id of a just-added/duplicated step — scrolled into view and briefly flashed.
  const [flashId, setFlashId] = useState<string | null>(null);
  // "Move to…" inline control: which step's mover is open, and its selections.
  const [moveOpenId, setMoveOpenId] = useState<string | null>(null);
  const [movePos, setMovePos] = useState<'before' | 'after'>('after');
  const [moveTarget, setMoveTarget] = useState('');
  // "Export as spec" panel state.
  const [showSpec, setShowSpec] = useState(false);
  const [specFramework, setSpecFramework] = useState<Framework>('playwright');
  const [specUrl, setSpecUrl] = useState('');

  // The spec's goto/visit URL defaults to the active tab's URL.
  useEffect(() => {
    void browser.tabs
      .query({ active: true, lastFocusedWindow: true })
      .then((tabs) => {
        const url = tabs[0]?.url ?? '';
        if (/^https?:/.test(url)) setSpecUrl(url);
      })
      .catch(() => undefined);
  }, []);

  const stepListRef = useRef<HTMLOListElement>(null);

  const pickTargetRef = useRef<PickTarget>(null);
  const recordingRef = useRef(false);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    function onMessage(message: unknown): void {
      if (!isRuntimeMessage(message)) return;
      if (message.type === MESSAGE_TYPES.FIELD_PICKED) {
        const d = message.payload.field;
        const target = pickTargetRef.current;
        if (target?.mode === 'step') {
          const stepId = target.id;
          pickTargetRef.current = null;
          setSteps((prev) =>
            prev.map((s) => (s.id === stepId ? { ...s, label: d.label, selector: d.selector } : s))
          );
          setPicking(false);
          setPickMode(null);
          void sendRuntimeMessage({ type: MESSAGE_TYPES.CANCEL_PICK });
        } else if (target?.mode === 'adhoc') {
          setAdhocFields((prev) => [
            ...prev,
            {
              id: newId('fld_'),
              selector: d.selector,
              fieldType: d.fieldType,
              label: d.label,
              hint: d.hint,
              generator: defaultGenerator(d.fieldType, d.hint),
            },
          ]);
        }
      } else if (message.type === MESSAGE_TYPES.PICK_CANCELLED) {
        setPicking(false);
        setPickMode(null);
      } else if (message.type === MESSAGE_TYPES.ACTION_RECORDED) {
        const step = message.payload.step;
        setSteps((prev) => {
          const last = prev[prev.length - 1];
          // Coalesce consecutive edits of the same field into one Fill step.
          if (
            step.kind === 'fill' &&
            last &&
            last.kind === 'fill' &&
            last.selector &&
            last.selector === step.selector
          ) {
            return prev.map((s, i) =>
              i === prev.length - 1 ? { ...last, ...step, id: last.id } : s
            );
          }
          return [...prev, { id: newId('stp_'), ...step }];
        });
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => {
      browser.runtime.onMessage.removeListener(onMessage);
      if (recordingRef.current) void sendRuntimeMessage({ type: MESSAGE_TYPES.STOP_RECORD });
    };
  }, [setSteps]);

  // One-shot seed from Scripts → Customize (syncs into local state, then clears).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!seed) return;
    setSteps(seed.steps);
    setFlowName(seed.name ?? '');
    setStatus(t('status.seedLoaded', { count: seed.steps.length }));
    onSeedConsumed();
  }, [seed, onSeedConsumed, setSteps, t]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Scroll a newly added/duplicated step into view and flash it, then clear.
  useEffect(() => {
    if (!flashId) return undefined;
    stepListRef.current
      ?.querySelector(`[data-step-id="${flashId}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const timer = setTimeout(() => setFlashId(null), 1200);
    return () => clearTimeout(timer);
  }, [flashId]);

  // ── Record ────────────────────────────────────────────────────────────────
  async function toggleRecord(): Promise<void> {
    setError(null);
    if (recording) {
      await sendRuntimeMessage({ type: MESSAGE_TYPES.STOP_RECORD });
      setRecording(false);
      setStatus(t('status.recorded', { count: steps.length }));
      return;
    }
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.START_RECORD,
      payload: { text: recordingText },
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setRecording(true);
    setStatus(t('status.recording'));
  }

  // ── Picking ───────────────────────────────────────────────────────────────
  async function startPick(target: PickTarget): Promise<void> {
    setError(null);
    pickTargetRef.current = target;
    const res = await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.START_PICK_FIELDS });
    if (!res.ok) {
      setError(res.error);
      pickTargetRef.current = null;
      return;
    }
    setPicking(true);
    setPickMode(target ? target.mode : null);
  }

  async function donePicking(): Promise<void> {
    await sendRuntimeMessage<Result<void>>({ type: MESSAGE_TYPES.CANCEL_PICK });
    pickTargetRef.current = null;
    setPicking(false);
    setPickMode(null);
  }

  // ── Steps ─────────────────────────────────────────────────────────────────
  function addStep(kind: StepKind): void {
    const step = newStep(kind);
    setSteps((prev) => [...prev, step]);
    setFlashId(step.id);
  }
  // Insert an exact copy of a step (new id) right after it, then flash it.
  function duplicateStep(id: string): void {
    const copyId = newId('stp_');
    setSteps((prev) => {
      const i = prev.findIndex((s) => s.id === id);
      if (i < 0) return prev;
      const next = [...prev];
      next.splice(i + 1, 0, { ...prev[i]!, id: copyId });
      return next;
    });
    setFlashId(copyId);
  }
  function updateStep(id: string, patch: Partial<WorkflowStep>): void {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }
  // Switching a fill step's generator drops any stale `genArg` — a number's
  // digit-count / an email's name-sync makes no sense on a different generator.
  function changeStepGenerator(id: string, generator: GeneratorId): void {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next: WorkflowStep = { ...s, generator };
        delete next.genArg;
        return next;
      })
    );
  }
  function setStepIndex(id: string, value: string): void {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next: WorkflowStep = { ...s };
        if (value === '') delete next.index;
        else next.index = Math.max(0, Number(value) || 0);
        return next;
      })
    );
  }
  function moveStep(id: string, dir: -1 | 1): void {
    setSteps((prev) => {
      const i = prev.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }
  /** Open the inline "Move to…" control for `id`, defaulting the target sensibly. */
  function openMover(id: string): void {
    const firstOther = steps.find((s) => s.id !== id);
    setMovePos('after');
    setMoveTarget(firstOther?.id ?? '');
    setMoveOpenId(id);
  }
  function applyMove(id: string): void {
    if (moveTarget) setSteps((prev) => moveStepRelative(prev, id, moveTarget, movePos));
    setMoveOpenId(null);
  }
  function removeStep(id: string): void {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  }
  // Toggle a step on/off: a disabled step stays in the flow (and in a saved
  // script) but is skipped at run time. The key is deleted when re-enabling.
  function toggleStep(id: string): void {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next: WorkflowStep = { ...s };
        if (next.disabled) delete next.disabled;
        else next.disabled = true;
        return next;
      })
    );
  }

  // Fill generators are emitted as in-page `{random:…}` tokens (see workflow.ts),
  // so a saved/copied flow re-randomizes on every run — no faker needed in the
  // page. A pool of `locale`-correct samples (for the kinds this flow actually
  // uses) is pre-generated here and baked in alongside them, so the token
  // resolves to real `locale` data on every future run instead of the fixed
  // UK-biased in-page fallback.
  async function buildScriptFor(list: WorkflowStep[]): Promise<string> {
    const localePool = await buildLocalePool(list, locale);
    return buildWorkflowScript(list, {
      hudSeconds,
      findTimeoutSeconds,
      localePool,
      text: flowText,
    });
  }
  async function buildFlow(): Promise<string> {
    return buildScriptFor(steps);
  }
  async function runSteps(list: WorkflowStep[], done: string): Promise<void> {
    setError(null);
    setStatus(null);
    if (!list.length) {
      setError(t('error.noSteps'));
      return;
    }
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
    setRunning(true);
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.RUN_SCRIPT,
      payload: { code: await buildScriptFor(list) },
    });
    if (regionApplied) {
      await sendRuntimeMessage({ type: MESSAGE_TYPES.RESTORE_REGION });
    }
    if (res.ok) setStatus(done);
    else {
      setError(res.error);
      setRunning(false);
    }
  }
  // Ask the running flow to abort. The flow polls a MAIN-world flag between steps
  // and inside its waits, so it stops within a step / one poll interval.
  async function stopFlow(): Promise<void> {
    setRunning(false);
    await sendRuntimeMessage({ type: MESSAGE_TYPES.STOP_SCRIPT });
    setStatus(t('status.stopRequested'));
  }
  async function runFlow(): Promise<void> {
    await runSteps(steps, t('status.ran', { count: steps.length }));
  }
  async function runFrom(index: number): Promise<void> {
    const list = steps.slice(index);
    await runSteps(list, t('status.ranFrom', { count: list.length, step: index + 1 }));
  }
  async function copyFlow(): Promise<void> {
    if (!steps.length) return;
    try {
      await navigator.clipboard.writeText(await buildFlow());
      setStatus(t('status.copied'));
    } catch {
      setError(t('error.clipboard'));
    }
  }
  async function saveFlow(): Promise<void> {
    setError(null);
    setStatus(null);
    if (!steps.length) return;
    const name = flowName.trim();
    if (!name) {
      setError(t('error.nameRequired'));
      return;
    }
    // Pull the live list so a duplicate name can be detected (case-insensitive).
    const listRes = await sendRuntimeMessage<Result<SavedScript[]>>({
      type: MESSAGE_TYPES.GET_SCRIPTS,
    });
    const existing = listRes.ok ? listRes.value : [];
    const clash = existing.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
    const code = await buildFlow();
    const now = nowMs();

    if (clash) {
      const overwrite = window.confirm(t('confirm.overwrite', { name: clash.name }));
      if (overwrite) {
        await persistScript({ ...clash, name, code, updatedAt: now });
        return;
      }
      const copy = uniqueName(name, new Set(existing.map((s) => s.name)));
      setFlowName(copy);
      await persistScript({ id: newId('scr_'), name: copy, code, createdAt: now, updatedAt: now });
      return;
    }
    await persistScript({ id: newId('scr_'), name, code, createdAt: now, updatedAt: now });
  }

  // Upsert (by id) into Scripts and report the result.
  async function persistScript(script: SavedScript): Promise<void> {
    const res = await sendRuntimeMessage<Result<SavedScript[]>>({
      type: MESSAGE_TYPES.SAVE_SCRIPT,
      payload: { script },
    });
    if (res.ok) setStatus(t('status.saved', { name: script.name }));
    else setError(res.error);
  }

  // ── Ad-hoc Insert (fast multi-field fill) ──────────────────────────────────
  function patchAdhoc(id: string, patch: Partial<PickedField>): void {
    setAdhocFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }
  function changeAdhocType(id: string, fieldType: FieldType): void {
    setAdhocFields((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const next: PickedField = {
          ...f,
          fieldType,
          generator: defaultGenerator(fieldType, f.hint),
        };
        delete next.genArg;
        return next;
      })
    );
  }
  // As with steps: a new generator invalidates any prior genArg.
  function changeAdhocGenerator(id: string, generator: GeneratorId): void {
    setAdhocFields((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const next: PickedField = { ...f, generator };
        delete next.genArg;
        return next;
      })
    );
  }
  function removeAdhoc(id: string): void {
    setAdhocFields((prev) => prev.filter((f) => f.id !== id));
  }
  async function adhocFillNow(): Promise<void> {
    setError(null);
    if (!adhocFields.length) {
      setError(t('error.pickFieldsFirst'));
      return;
    }
    await ensureFaker(locale);
    // One person for the whole batch so name-synced fields (First/Last/Full/Email)
    // agree with each other.
    const faker = getFaker(locale);
    const person: PersonName = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };
    const code = buildScript(adhocFields.map((f) => buildInstruction(f, locale, person)));
    const res = await sendRuntimeMessage<Result<void>>({
      type: MESSAGE_TYPES.RUN_SCRIPT,
      payload: { code },
    });
    if (res.ok) setStatus(t('status.filled', { count: adhocFields.length }));
    else setError(res.error);
  }
  function adhocAddAsSteps(): void {
    if (!adhocFields.length) return;
    setSteps((prev) => [...prev, ...adhocFields.map(fieldToStep)]);
    setStatus(t('status.addedAsSteps', { count: adhocFields.length }));
    setAdhocFields([]);
  }

  const busy = picking || recording;

  const generatorLabel = (g: GeneratorId): string => t.dyn(`generator.${g}`);
  const formatNumber = (n: number): string => n.toLocaleString(intlLocale);

  // Translated counterpart of workflow.ts's `describeStep` (which stays English
  // for its other callers): one whole-sentence template per step shape.
  function describe(s: WorkflowStep): string {
    const target = s.label || s.selector || '';
    switch (s.kind) {
      case 'click':
        return t('desc.click', { text: s.text ?? '' });
      case 'clickEl':
        return t('desc.clickEl', { target });
      case 'wait':
        return t('desc.wait', { ms: formatNumber(s.ms ?? 0) });
      case 'waitEl':
        return t('desc.waitEl', { selector: s.selector ?? '' });
      case 'press':
        return t('desc.press', { key: s.key ?? '' });
      case 'runjs':
        return t('desc.runjs', { count: (s.code ?? '').length });
      case 'fill':
        return s.generator && s.generator !== 'custom'
          ? t('desc.fillRandom', { target, generator: generatorLabel(s.generator) })
          : t('desc.fillValue', { target, value: s.value ?? '' });
      case 'select':
        switch (s.optionMode ?? 'text') {
          case 'first':
            return t('desc.selectFirst', { target });
          case 'random':
            return t('desc.selectRandom', { target });
          default:
            return t('desc.selectText', { target, value: s.value ?? '' });
        }
      case 'radio':
        return t('desc.radio', { target, value: s.value ?? '' });
      case 'check':
        return t(s.checked ? 'desc.check' : 'desc.uncheck', { target });
      default:
        return s.kind;
    }
  }

  return (
    <div className="tab">
      <div className="row">
        <IconActionButton
          icon={recording ? '■' : '●'}
          label={recording ? t('stopRecording') : t('record')}
          className={recording ? 'danger' : 'primary'}
          disabled={picking}
          onClick={() => void toggleRecord()}
        />
        <button
          type="button"
          onClick={() => setAdhocOpen((v) => !v)}
          disabled={recording}
          aria-expanded={adhocOpen}
        >
          {t('adhoc.toggle')} {adhocOpen ? '▾' : dir === 'rtl' ? '◂' : '▸'}
        </button>
        <label className="field-label" htmlFor="recorder-locale">
          {t('locale')}
        </label>
        <select
          id="recorder-locale"
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
          title={t('locale.title')}
        >
          {SUPPORTED_LOCALES.map((l) => (
            <option key={l} value={l}>
              {localeCountryName(l, language)}
            </option>
          ))}
        </select>
        <label className="field-label" htmlFor="recorder-region">
          {t('region')}
        </label>
        <select
          id="recorder-region"
          value={regionId}
          onChange={(e) => setRegionId(e.target.value)}
          title={t('region.title')}
        >
          <option value="none">{tc('none')}</option>
          {REGIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {regionLabel(r)}
            </option>
          ))}
        </select>
      </div>

      {recording && <p className="hint">{t('recordingHint')}</p>}

      {adhocOpen && (
        <div className="adhoc-panel">
          <div className="row">
            {picking && pickMode === 'adhoc' ? (
              <button type="button" className="primary" onClick={() => void donePicking()}>
                {t('adhoc.donePicking')}
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                disabled={recording}
                onClick={() => void startPick({ mode: 'adhoc' })}
              >
                {t('adhoc.pickFields')}
              </button>
            )}
            <span className="hint">{t('adhoc.pickHint')}</span>
          </div>
          <ul className="field-list">
            {adhocFields.map((f) => (
              <li key={f.id} className="field-card">
                <div className="field-head">
                  <span className="field-label-text" title={f.selector} dir="auto">
                    {f.label}
                  </span>
                  <button
                    type="button"
                    className="danger remove"
                    aria-label={t('adhoc.removeField')}
                    title={t('adhoc.removeField')}
                    onClick={() => removeAdhoc(f.id)}
                  >
                    ✕
                  </button>
                </div>
                <div className="field-controls">
                  <select
                    value={f.fieldType}
                    onChange={(e) => changeAdhocType(f.id, e.target.value as FieldType)}
                    title={t('adhoc.fieldType')}
                  >
                    {FIELD_TYPES.map((ft) => (
                      <option key={ft} value={ft}>
                        {t.dyn(`fieldType.${ft}`)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={f.generator}
                    onChange={(e) => changeAdhocGenerator(f.id, e.target.value as GeneratorId)}
                    title={t('adhoc.generator')}
                  >
                    {generatorsFor(f.fieldType).map((g) => (
                      <option key={g} value={g}>
                        {generatorLabel(g)}
                      </option>
                    ))}
                  </select>
                  <GenArgControls
                    generator={f.generator}
                    genArg={f.genArg}
                    onChange={(genArg) => patchAdhoc(f.id, { genArg })}
                  />
                </div>
                {f.generator === 'custom' && (
                  <input
                    className="name-input"
                    placeholder={t('adhoc.customValue')}
                    dir="auto"
                    value={f.customValue ?? ''}
                    onChange={(e) => patchAdhoc(f.id, { customValue: e.target.value })}
                  />
                )}
              </li>
            ))}
          </ul>
          {adhocFields.length > 0 && (
            <div className="row">
              <button type="button" className="primary" onClick={() => void adhocFillNow()}>
                {t('adhoc.fillNow')}
              </button>
              <button type="button" onClick={adhocAddAsSteps}>
                {t('adhoc.addAsSteps')}
              </button>
              <button type="button" onClick={() => setAdhocFields([])}>
                {tc('clear')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="row">
        {STEP_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => addStep(k)}>
            {t('addStep', { kind: t.dyn(`kind.${k}`) })}
          </button>
        ))}
      </div>

      {picking && pickMode === 'step' && <p className="hint">{t('pickStepHint')}</p>}
      {steps.length === 0 && !recording && <p className="hint">{t('empty')}</p>}

      <ol className="step-list" ref={stepListRef}>
        {steps.map((s, i) => (
          <li
            key={s.id}
            data-step-id={s.id}
            className={
              'step-card' + (s.disabled ? ' disabled' : '') + (s.id === flashId ? ' flash' : '')
            }
          >
            <div className="step-head">
              <span className="step-num" title={t('step.position')}>
                #{i + 1}
              </span>
              <span className="step-kind">{t.dyn(`kind.${s.kind}`)}</span>
              <span className="step-desc" title={s.selector ?? ''}>
                {describe(s)}
              </span>
              <span className="step-actions">
                <button
                  type="button"
                  className={s.disabled ? 'toggle-step' : 'toggle-step on'}
                  title={s.disabled ? t('step.enableTitle') : t('step.disableTitle')}
                  aria-label={s.disabled ? t('step.enable') : t('step.disable')}
                  aria-pressed={!s.disabled}
                  onClick={() => toggleStep(s.id)}
                >
                  ⏻
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || s.disabled}
                  title={t('step.runFromTitle')}
                  aria-label={t('step.runFrom')}
                  onClick={() => void runFrom(i)}
                >
                  ▶
                </button>
                <button
                  type="button"
                  disabled={i === 0}
                  title={t('step.moveUp')}
                  aria-label={t('step.moveUp')}
                  onClick={() => moveStep(s.id, -1)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  disabled={i === steps.length - 1}
                  title={t('step.moveDown')}
                  aria-label={t('step.moveDown')}
                  onClick={() => moveStep(s.id, 1)}
                >
                  ▼
                </button>
                <button
                  type="button"
                  disabled={steps.length < 2}
                  title={t('step.moveTitle')}
                  aria-label={t('step.move')}
                  onClick={() => openMover(s.id)}
                >
                  ⇄
                </button>
                <button
                  type="button"
                  title={t('step.duplicate')}
                  aria-label={t('step.duplicate')}
                  onClick={() => duplicateStep(s.id)}
                >
                  ⧉
                </button>
                <button
                  type="button"
                  className="danger"
                  title={t('step.remove')}
                  aria-label={t('step.remove')}
                  onClick={() => removeStep(s.id)}
                >
                  ✕
                </button>
              </span>
            </div>

            {moveOpenId === s.id && (
              <div className="row step-move">
                <span className="field-label">{t('move.label')}</span>
                <select
                  aria-label={t('move.position')}
                  value={movePos}
                  onChange={(e) => setMovePos(e.target.value === 'before' ? 'before' : 'after')}
                >
                  <option value="before">{t('move.before')}</option>
                  <option value="after">{t('move.after')}</option>
                </select>
                <select
                  aria-label={t('move.target')}
                  value={moveTarget}
                  onChange={(e) => setMoveTarget(e.target.value)}
                >
                  {steps
                    .filter((other) => other.id !== s.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {t('move.targetOption', {
                          n: steps.findIndex((x) => x.id === other.id) + 1,
                          description: describe(other),
                        })}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="primary"
                  disabled={!moveTarget}
                  onClick={() => applyMove(s.id)}
                >
                  {t('move.go')}
                </button>
                <button type="button" onClick={() => setMoveOpenId(null)}>
                  {tc('cancel')}
                </button>
              </div>
            )}

            <input
              className="name-input step-name"
              placeholder={t('field.name')}
              dir="auto"
              value={s.name ?? ''}
              onChange={(e) => updateStep(s.id, { name: e.target.value })}
            />

            {s.kind === 'click' && (
              <input
                className="name-input"
                placeholder={t('field.buttonText')}
                dir="auto"
                value={s.text ?? ''}
                onChange={(e) => updateStep(s.id, { text: e.target.value })}
              />
            )}
            {s.kind === 'wait' && (
              <input
                className="name-input"
                type="number"
                placeholder={t('field.milliseconds')}
                value={s.ms ?? 0}
                onChange={(e) => updateStep(s.id, { ms: Number(e.target.value) || 0 })}
              />
            )}
            {s.kind === 'press' && (
              <div className="step-target">
                <input
                  className="name-input"
                  placeholder={t('field.key')}
                  dir="ltr"
                  value={s.key ?? ''}
                  onChange={(e) => updateStep(s.id, { key: e.target.value })}
                />
                <input
                  className="name-input"
                  placeholder={t('field.pressTarget')}
                  dir="ltr"
                  value={s.selector ?? ''}
                  onChange={(e) => updateStep(s.id, { selector: e.target.value })}
                />
              </div>
            )}
            {s.kind === 'runjs' && (
              <textarea
                className="code-input"
                spellCheck={false}
                placeholder={t('field.code')}
                dir="ltr"
                value={s.code ?? ''}
                onChange={(e) => updateStep(s.id, { code: e.target.value })}
              />
            )}

            {TARGET_KINDS.includes(s.kind) && (
              <>
                <div className="step-target">
                  <input
                    className="name-input"
                    placeholder={t('field.label')}
                    dir="auto"
                    value={s.label ?? ''}
                    onChange={(e) => updateStep(s.id, { label: e.target.value })}
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder={t('field.nth')}
                    title={t('field.nthTitle')}
                    style={{ width: '4rem', flex: '0 0 auto' }}
                    value={s.index ?? ''}
                    onChange={(e) => setStepIndex(s.id, e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void startPick({ mode: 'step', id: s.id })}
                  >
                    {t('field.pick')}
                  </button>
                </div>
                <input
                  className="name-input"
                  placeholder={t('field.selector')}
                  dir="ltr"
                  value={s.selector ?? ''}
                  onChange={(e) => updateStep(s.id, { selector: e.target.value })}
                />
              </>
            )}
            {s.kind === 'waitEl' && (
              <input
                className="name-input"
                type="number"
                placeholder={t('field.timeout', { ms: 15000 })}
                value={s.ms ?? ''}
                onChange={(e) => updateStep(s.id, { ms: Number(e.target.value) || 0 })}
              />
            )}
            {s.kind === 'fill' && (
              <div className="step-target">
                <select
                  value={s.generator ?? 'custom'}
                  onChange={(e) => changeStepGenerator(s.id, e.target.value as GeneratorId)}
                  title={t('field.valueSource')}
                >
                  {generatorsFor('text').map((g) => (
                    <option key={g} value={g}>
                      {g === 'custom' ? t('field.staticValue') : generatorLabel(g)}
                    </option>
                  ))}
                </select>
                {(s.generator ?? 'custom') === 'custom' ? (
                  <input
                    className="name-input"
                    placeholder={t('field.value')}
                    title={t('field.valueTitle')}
                    dir="auto"
                    value={s.value ?? ''}
                    onChange={(e) => updateStep(s.id, { value: e.target.value })}
                  />
                ) : s.generator === 'number' || s.generator === 'email' ? (
                  <GenArgControls
                    generator={s.generator}
                    genArg={s.genArg}
                    onChange={(genArg) => updateStep(s.id, { genArg })}
                  />
                ) : (
                  <span className="hint" style={{ flex: 1, alignSelf: 'center' }}>
                    {t('field.randomEachRun', {
                      generator: generatorLabel(s.generator ?? 'custom'),
                    })}
                  </span>
                )}
              </div>
            )}
            {s.kind === 'select' && (
              <div className="step-target">
                <select
                  value={s.optionMode ?? 'text'}
                  onChange={(e) => updateStep(s.id, { optionMode: e.target.value as SelectMode })}
                >
                  <option value="text">{t('field.optionText')}</option>
                  <option value="first">{t('field.firstOption')}</option>
                  <option value="random">{t('field.randomOption')}</option>
                </select>
                {(s.optionMode ?? 'text') === 'text' && (
                  <input
                    className="name-input"
                    placeholder={t('field.optionToMatch')}
                    dir="auto"
                    value={s.value ?? ''}
                    onChange={(e) => updateStep(s.id, { value: e.target.value })}
                  />
                )}
              </div>
            )}
            {s.kind === 'radio' && (
              <input
                className="name-input"
                placeholder={t('field.radioValue')}
                dir="auto"
                value={s.value ?? ''}
                onChange={(e) => updateStep(s.id, { value: e.target.value })}
              />
            )}
            {s.kind === 'check' && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={s.checked ?? true}
                  onChange={(e) => updateStep(s.id, { checked: e.target.checked })}
                />
                {t('field.checked')}
              </label>
            )}
          </li>
        ))}
      </ol>

      {steps.length > 0 && (
        <>
          <input
            className="name-input"
            placeholder={t('flow.name')}
            aria-label={t('flow.nameAria')}
            dir="auto"
            value={flowName}
            onChange={(e) => setFlowName(e.target.value)}
          />
          <div className="row">
            <button type="button" className="primary" onClick={() => void runFlow()}>
              {t('flow.run')}
            </button>
            {running && (
              <button
                type="button"
                className="danger"
                title={t('flow.stopTitle')}
                onClick={() => void stopFlow()}
              >
                {t('flow.stop')}
              </button>
            )}
            <button type="button" onClick={() => void copyFlow()}>
              {t('flow.copy')}
            </button>
            <button
              type="button"
              disabled={!flowName.trim()}
              title={flowName.trim() ? t('flow.saveTitle') : t('flow.saveNeedsName')}
              onClick={() => void saveFlow()}
            >
              {t('flow.save')}
            </button>
            <button
              type="button"
              onClick={() => {
                setSteps([]);
                setFlowName('');
              }}
            >
              {tc('clear')}
            </button>
          </div>

          <div className="export-panel">
            <div className="row">
              <button type="button" onClick={() => setShowSpec((v) => !v)}>
                {showSpec ? t('spec.hide') : t('spec.export')}
              </button>
              {showSpec && (
                <>
                  <select
                    aria-label={t('spec.framework')}
                    value={specFramework}
                    onChange={(e) => setSpecFramework(e.target.value as Framework)}
                  >
                    {FRAMEWORKS.map((f) => (
                      <option key={f} value={f}>
                        {FRAMEWORK_LABELS[f]}
                      </option>
                    ))}
                  </select>
                  <CopyButton
                    text={buildSpec(steps, specFramework, {
                      testName: flowName.trim() || 'recorded flow',
                      ...(specUrl ? { url: specUrl } : {}),
                    })}
                    label={t('spec.copy')}
                  />
                </>
              )}
            </div>
            {showSpec && (
              <>
                <p className="hint dim">
                  {t.rich('spec.hint', {
                    file: (
                      <bdi dir="ltr">
                        {specFilename(specFramework, flowName || 'recorded flow')}
                      </bdi>
                    ),
                    url: <bdi dir="ltr">{specUrl || 'http://localhost:3000'}</bdi>,
                  })}
                </p>
                <pre className="snippet-code spec-code" dir="ltr">
                  {buildSpec(steps, specFramework, {
                    testName: flowName.trim() || 'recorded flow',
                    ...(specUrl ? { url: specUrl } : {}),
                  })}
                </pre>
              </>
            )}
          </div>
        </>
      )}

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
