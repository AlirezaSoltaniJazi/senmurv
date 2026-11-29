import { describe, expect, it } from 'vitest';
import EN_PAGE from '@/locales/en/page.json';
import {
  applyPageText,
  CONTENT_EN,
  failPage,
  failureOf,
  PageFailureError,
  pageDir,
  pageText,
  sanitizePageText,
} from '@/content/page-text';

// Module state is shared across these tests, so they run in order and each
// sets what it asserts on.
describe('content page text', () => {
  it('keeps the picker-graph English map identical to page.json', () => {
    for (const [key, english] of Object.entries(CONTENT_EN)) {
      expect(EN_PAGE[key as keyof typeof EN_PAGE]).toBe(english);
    }
  });

  it('falls back to the supplied English, placeholders filled', () => {
    expect(pageText('recording.badge', CONTENT_EN['recording.badge'])).toBe(
      '● Recording — Stop in the panel'
    );
    expect(pageDir()).toBe('ltr');
  });

  it('uses the panel-supplied translation and direction once applied', () => {
    applyPageText({ dir: 'rtl', labels: { 'tabOrder.truncated': '{shown} از {total}' } });
    expect(
      pageText('tabOrder.truncated', EN_PAGE['tabOrder.truncated'], { shown: 2, total: 9 })
    ).toBe('2 از 9');
    expect(pageDir()).toBe('rtl');
  });

  it('merges later payloads and ignores malformed parts', () => {
    applyPageText({ dir: 'sideways', labels: { 'stack.hit': 'برخورد', 'stack.intercepts': 7 } });
    applyPageText(undefined);
    expect(pageText('stack.hit', 'hit')).toBe('برخورد');
    expect(pageText('stack.intercepts', 'intercepts ↓')).toBe('intercepts ↓');
    expect(pageText('tabOrder.truncated', 'x', { shown: 1, total: 2 })).toBe('1 از 2');
    expect(pageDir()).toBe('rtl');
  });

  it('codes failures in the page namespace with English text', () => {
    expect(failPage('login.noLoginButton', { query: '#go' })).toEqual({
      ok: false,
      error: 'Could not find the login button ("#go").',
      code: 'page:login.noLoginButton',
      vars: { query: '#go' },
    });
  });

  it('carries a coded failure through a thrown PageFailureError', () => {
    const failure = failPage('error.matchGone');
    expect(failureOf(new PageFailureError(failure))).toEqual(failure);
    expect(failureOf(new Error('plain'))).toBeNull();
    expect(failureOf('nope')).toBeNull();
  });
});

describe('sanitizePageText', () => {
  it('keeps a valid dir and string labels', () => {
    expect(sanitizePageText({ dir: 'rtl', labels: { a: 'x' } })).toEqual({
      dir: 'rtl',
      labels: { a: 'x' },
    });
  });

  it('drops malformed parts instead of throwing', () => {
    expect(sanitizePageText(null)).toEqual({});
    expect(sanitizePageText('rtl')).toEqual({});
    expect(sanitizePageText({ dir: 'up', labels: { a: 1, b: '', c: 'ok' } })).toEqual({
      labels: { c: 'ok' },
    });
  });
});
