import type {
  BoundaryCase,
  FieldConstraint,
  FieldContract,
  ValiditySnapshot,
} from '@/shared/types';

/**
 * Pure validation-contract extraction for the Validation Inspector: read every
 * client-side constraint a form control declares (type, required, length, range,
 * step, pattern, autocomplete, …), explain a `pattern` in plain English, and turn
 * the constraints into a boundary-test checklist.
 *
 * Chrome-free and DOM-injectable — it reads attributes off an element. The live
 * `ValidityState` is read here too but guarded, since happy-dom and non-control
 * elements may not expose one; the checklist is derived from the constraints, so
 * it stays fully deterministic under test.
 */

/**
 * Stable id (+ values) of the gloss `explainPattern` gives a `pattern` — what the
 * UI translates on. `count` (a number, for plural forms) is the length or upper
 * bound; `regex` is the raw pattern for the two fallback glosses.
 */
export interface PatternGloss {
  readonly code:
    | 'exactDigits'
    | 'digitRange'
    | 'minDigits'
    | 'digitsOnly'
    | 'digitsOnlyOptional'
    | 'lettersOnly'
    | 'lettersDigits'
    | 'lettersDigitsSpaces'
    | 'minChars'
    | 'charRange'
    | 'emailLike'
    | 'wholeMatch'
    | 'containsMatch';
  readonly vars: Readonly<Record<string, string | number>>;
}

/** Classify a common `pattern` regex into a `PatternGloss`. */
export function describePattern(pattern: string): PatternGloss {
  const p = pattern.trim();
  const anchored = p.startsWith('^') && p.endsWith('$');
  const core = p.replace(/^\^/, '').replace(/\$$/, '');

  let m = /^(?:\\d|\[0-9\])\{(\d+)\}$/.exec(core);
  if (m) return { code: 'exactDigits', vars: { count: Number(m[1]) } };
  m = /^(?:\\d|\[0-9\])\{(\d+),(\d+)\}$/.exec(core);
  if (m) return { code: 'digitRange', vars: { min: Number(m[1]), count: Number(m[2]) } };
  m = /^(?:\\d|\[0-9\])\{(\d+),\}$/.exec(core);
  if (m) return { code: 'minDigits', vars: { count: Number(m[1]) } };
  if (/^(?:\\d|\[0-9\])\+$/.test(core)) return { code: 'digitsOnly', vars: {} };
  if (/^(?:\\d|\[0-9\])\*$/.test(core)) return { code: 'digitsOnlyOptional', vars: {} };
  if (/^\[a-zA-Z\]\+$/.test(core)) return { code: 'lettersOnly', vars: {} };
  if (/^\[a-zA-Z0-9\]\+$/.test(core)) return { code: 'lettersDigits', vars: {} };
  if (/^\[a-zA-Z0-9\\s \]\+$/.test(core)) return { code: 'lettersDigitsSpaces', vars: {} };

  m = /^\.\{(\d+),\}$/.exec(core);
  if (m) return { code: 'minChars', vars: { count: Number(m[1]) } };
  m = /^\.\{(\d+),(\d+)\}$/.exec(core);
  if (m) return { code: 'charRange', vars: { min: Number(m[1]), count: Number(m[2]) } };

  if (/@/.test(p)) return { code: 'emailLike', vars: {} };
  return { code: anchored ? 'wholeMatch' : 'containsMatch', vars: { regex: pattern } };
}

/** The English text of each gloss; `{name}` is filled from the gloss's vars. */
const PATTERN_GLOSS_TEXT: Record<PatternGloss['code'], string> = {
  exactDigits: 'exactly {count} digits',
  digitRange: '{min} to {count} digits',
  minDigits: 'at least {count} digits',
  digitsOnly: 'digits only',
  digitsOnlyOptional: 'digits only (may be empty)',
  lettersOnly: 'letters only',
  lettersDigits: 'letters and digits only',
  lettersDigitsSpaces: 'letters, digits and spaces',
  minChars: 'at least {count} characters',
  charRange: '{min} to {count} characters',
  emailLike: 'an email-style value',
  wholeMatch: 'the whole value must match /{regex}/',
  containsMatch: 'the value must contain a match for /{regex}/',
};

/** Best-effort plain-English gloss of a common `pattern` regex. */
export function explainPattern(pattern: string): string {
  const gloss = describePattern(pattern);
  return PATTERN_GLOSS_TEXT[gloss.code].replace(/\{(\w+)\}/g, (whole, name: string) =>
    String(gloss.vars[name] ?? whole)
  );
}

const RANGE_LENGTH_ATTRS = [
  'minlength',
  'maxlength',
  'min',
  'max',
  'step',
  'inputmode',
  'autocomplete',
  'accept',
  'size',
] as const;

const READONLY_FLAGS = [
  'valueMissing',
  'typeMismatch',
  'patternMismatch',
  'tooLong',
  'tooShort',
  'rangeUnderflow',
  'rangeOverflow',
  'stepMismatch',
  'badInput',
] as const;

function readValidity(el: Element): ValiditySnapshot | null {
  const v = (el as HTMLInputElement).validity as ValidityState | undefined;
  if (!v || typeof v.valid !== 'boolean') return null;
  const flags = v as unknown as Record<string, boolean>;
  return { valid: v.valid, failing: READONLY_FLAGS.filter((f) => flags[f] === true) };
}

/** Extract the full client-side validation contract of a form control. */
export function readFieldContract(el: Element): FieldContract {
  const tag = el.tagName.toLowerCase();
  const type = tag === 'input' ? (el.getAttribute('type') ?? 'text').toLowerCase() : tag;
  const required = el.hasAttribute('required') || el.getAttribute('aria-required') === 'true';
  const readOnly = (el as HTMLInputElement).readOnly === true || el.hasAttribute('readonly');
  const isFormField =
    /^(input|select|textarea)$/.test(tag) || el.getAttribute('contenteditable') === 'true';

  const constraints: FieldConstraint[] = [];
  const add = (name: string, value: string, detail?: string): void => {
    constraints.push(detail !== undefined ? { name, value, detail } : { name, value });
  };

  if (required) add('required', 'yes');
  for (const attr of RANGE_LENGTH_ATTRS) {
    const value = el.getAttribute(attr);
    if (value !== null) add(attr, value);
  }
  if (el.hasAttribute('multiple')) add('multiple', 'yes');
  if (readOnly) add('readonly', 'yes');
  const pattern = el.getAttribute('pattern');
  if (pattern !== null) add('pattern', pattern, explainPattern(pattern));

  return {
    tag,
    label: type === tag ? tag : `input[type=${type}]`,
    type,
    required,
    isFormField,
    constraints,
    validity: readValidity(el),
  };
}

function constraintValue(contract: FieldContract, name: string): string | undefined {
  return contract.constraints.find((c) => c.name === name)?.value;
}
function constraintNumber(contract: FieldContract, name: string): number | null {
  const value = constraintValue(contract, name);
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const REPEAT_CAP = 64;

/** Build a boundary-test checklist from a field's constraints. */
export function buildBoundaryChecklist(contract: FieldContract): BoundaryCase[] {
  const cases: BoundaryCase[] = [];

  if (contract.required) {
    cases.push({ category: 'empty', code: 'empty', label: 'Empty', example: '', expect: 'reject' });
    cases.push({
      category: 'empty',
      code: 'whitespaceOnly',
      label: 'Whitespace only',
      example: '   ',
      expect: 'review',
    });
  }

  const maxlength = constraintNumber(contract, 'maxlength');
  if (maxlength !== null) {
    cases.push({
      category: 'length',
      code: 'exactMaxlength',
      vars: { n: maxlength },
      label: `Exactly maxlength (${maxlength})`,
      example: 'a'.repeat(Math.min(maxlength, REPEAT_CAP)),
      expect: 'accept',
    });
    cases.push({
      category: 'length',
      code: 'overMaxlength',
      vars: { n: maxlength + 1 },
      label: `Over maxlength (${maxlength + 1}, via paste)`,
      example: 'a'.repeat(Math.min(maxlength + 1, REPEAT_CAP + 1)),
      expect: 'reject',
    });
  }

  const minlength = constraintNumber(contract, 'minlength');
  if (minlength !== null && minlength > 0) {
    cases.push({
      category: 'length',
      code: 'underMinlength',
      vars: { n: minlength - 1 },
      label: `Under minlength (${minlength - 1})`,
      example: 'a'.repeat(minlength - 1),
      expect: 'reject',
    });
    cases.push({
      category: 'length',
      code: 'exactMinlength',
      vars: { n: minlength },
      label: `Exactly minlength (${minlength})`,
      example: 'a'.repeat(minlength),
      expect: 'accept',
    });
  }

  const min = constraintNumber(contract, 'min');
  const max = constraintNumber(contract, 'max');
  const step = constraintNumber(contract, 'step');
  if (min !== null) {
    cases.push({
      category: 'range',
      code: 'belowMin',
      vars: { n: min - 1 },
      label: `Below min (${min - 1})`,
      example: String(min - 1),
      expect: 'reject',
    });
    cases.push({
      category: 'range',
      code: 'atMin',
      vars: { n: min },
      label: `At min (${min})`,
      example: String(min),
      expect: 'accept',
    });
  }
  if (max !== null) {
    cases.push({
      category: 'range',
      code: 'atMax',
      vars: { n: max },
      label: `At max (${max})`,
      example: String(max),
      expect: 'accept',
    });
    cases.push({
      category: 'range',
      code: 'aboveMax',
      vars: { n: max + 1 },
      label: `Above max (${max + 1})`,
      example: String(max + 1),
      expect: 'reject',
    });
  }
  if (step !== null && step > 0) {
    const base = min ?? 0;
    cases.push({
      category: 'range',
      code: 'offStep',
      vars: { n: base + step / 2 },
      label: `Off-step (${base + step / 2})`,
      example: String(base + step / 2),
      expect: 'reject',
    });
  }

  if (constraintValue(contract, 'pattern') !== undefined) {
    cases.push({
      category: 'pattern',
      code: 'patternMismatch',
      label: 'Pattern mismatch',
      example: null,
      expect: 'reject',
    });
  }

  if (contract.type === 'email') {
    cases.push({
      category: 'format',
      code: 'invalidEmail',
      label: 'Missing @ (invalid email)',
      example: 'not-an-email',
      expect: 'reject',
    });
    cases.push({
      category: 'format',
      code: 'validEmail',
      label: 'Valid email',
      example: 'test@example.com',
      expect: 'accept',
    });
  } else if (contract.type === 'number') {
    cases.push({
      category: 'format',
      code: 'nonNumeric',
      label: 'Non-numeric',
      example: 'abc',
      expect: 'reject',
    });
  } else if (contract.type === 'url') {
    cases.push({
      category: 'format',
      code: 'notUrl',
      label: 'Not a URL',
      example: 'nope',
      expect: 'reject',
    });
  }

  if (/^(text|search|email|tel|url)$/.test(contract.type) || contract.tag === 'textarea') {
    cases.push({
      category: 'edge',
      code: 'unicode',
      label: 'Unicode / emoji',
      example: 'Zoë 你好 😀',
      expect: 'review',
    });
  }

  return cases;
}
