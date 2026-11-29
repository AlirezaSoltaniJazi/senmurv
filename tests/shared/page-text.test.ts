import { describe, expect, it } from 'vitest';
import EN_PAGE from '@/locales/en/page.json';
import {
  COLOR_PAGE_KEYS,
  FLOW_PAGE_KEYS,
  MEASURE_PAGE_KEYS,
  RECORDING_PAGE_KEYS,
  STACK_PAGE_KEYS,
  TAB_ORDER_PAGE_KEYS,
} from '@/shared/page-text';

describe('page text key lists', () => {
  it('cover every page.json key used for drawn / returned text exactly once', () => {
    const listed = [
      ...RECORDING_PAGE_KEYS,
      ...STACK_PAGE_KEYS,
      ...MEASURE_PAGE_KEYS,
      ...COLOR_PAGE_KEYS,
      ...TAB_ORDER_PAGE_KEYS,
      ...FLOW_PAGE_KEYS,
    ];
    expect(new Set(listed).size).toBe(listed.length);
    // Everything else in page.json is a coded failure (error.* / login.*),
    // translated by the panel from its code — never sent as a label.
    const rest = Object.keys(EN_PAGE).filter((k) => !(listed as string[]).includes(k));
    expect(rest.every((k) => k.startsWith('error.') || k.startsWith('login.'))).toBe(true);
  });

  it('keeps every page.json value a plain string (the page cannot pick plurals)', () => {
    for (const value of Object.values(EN_PAGE)) expect(typeof value).toBe('string');
  });
});
