import { afterEach, describe, expect, it } from 'vitest';
import { failureFactory, isCodedFailure, parseErrorCode } from '@/shared/errors';
import { localizeResult, setErrorLocalizer } from '@/shared/messages';

const EN = { notFound: 'No tab “{name}”.', plain: 'Nope.' } as const;
const fail = failureFactory('errors', EN);

afterEach(() => setErrorLocalizer(null));

describe('failureFactory', () => {
  it('keeps the English text and adds a namespaced code + vars', () => {
    expect(fail('notFound', { name: 'x' })).toEqual({
      ok: false,
      error: 'No tab “x”.',
      code: 'errors:notFound',
      vars: { name: 'x' },
    });
    expect(fail('plain')).toEqual({ ok: false, error: 'Nope.', code: 'errors:plain' });
  });

  it('recognises coded failures and parses codes', () => {
    expect(isCodedFailure(fail('plain'))).toBe(true);
    expect(isCodedFailure({ ok: false, error: 'x' })).toBe(false);
    expect(isCodedFailure({ ok: true, value: 1 })).toBe(false);
    expect(parseErrorCode('errors-import:bad.key')).toEqual({
      namespace: 'errors-import',
      key: 'bad.key',
    });
    expect(parseErrorCode('nocode')).toBeNull();
  });
});

describe('localizeResult (central panel-side translation)', () => {
  it('is a no-op until a localizer is registered', () => {
    const res = fail('plain');
    expect(localizeResult(res)).toBe(res);
  });

  it('translates coded failures and leaves everything else alone', () => {
    setErrorLocalizer((code, vars) => `[${code}|${String(vars?.name ?? '')}]`);
    expect(localizeResult(fail('notFound', { name: 'y' })).error).toBe('[errors:notFound|y]');
    const uncoded = { ok: false, error: 'raw' };
    expect(localizeResult(uncoded)).toBe(uncoded);
    const ok = { ok: true, value: 3 };
    expect(localizeResult(ok)).toBe(ok);
  });
});
