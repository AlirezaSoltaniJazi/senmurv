import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '@/shared/constants';
import {
  clearDefaultOtpRecord,
  clearDefaultPasswordRecord,
  DEFAULT_PREFS,
  deleteAccount,
  deleteChecklist,
  deleteNote,
  deleteProfile,
  deleteQueryParamSet,
  deleteScorecard,
  deleteScorecardTemplate,
  deleteScript,
  deleteTask,
  getAccounts,
  getAccountsGroupOrder,
  getAccountsSecurityConfig,
  getChecklists,
  getDefaultOtpRecord,
  getDefaultPasswordRecord,
  getNotes,
  getPrefs,
  PREFS_VERSION,
  getProfiles,
  getQueryParamSets,
  getScorecards,
  getScorecardTemplates,
  getScripts,
  getTasks,
  isAccount,
  isAccountsSecurityConfig,
  isChecklist,
  isDefaultOtpRecord,
  isDefaultPasswordRecord,
  isNote,
  isQueryParamSet,
  isScorecard,
  isScorecardTemplate,
  isSavedScript,
  isTimeEntry,
  isValueProfile,
  savePrefs,
  saveAccounts,
  saveProfiles,
  saveQueryParamSets,
  setAccountsGroupOrder,
  setAccountsSecurityConfig,
  setDefaultOtpRecord,
  setDefaultPasswordRecord,
  upsertAccountStored,
  upsertChecklist,
  upsertNote,
  upsertProfileStored,
  upsertQueryParamSet,
  upsertScorecard,
  upsertScorecardTemplate,
  upsertScript,
  upsertTask,
} from '@/shared/storage';
import type {
  Account,
  AccountsSecurityConfig,
  Checklist,
  DefaultOtpRecord,
  DefaultPasswordRecord,
  Note,
  SavedScript,
  TimeEntry,
  ValueProfile,
} from '@/shared/types';
import type { QueryParamSet } from '@/shared/tools/query-params';
import type { Scorecard, ScorecardTemplate } from '@/shared/tools/scorecard';
import { store } from '../setup';

function makeScript(overrides: Partial<SavedScript> = {}): SavedScript {
  return {
    id: 'scr_1',
    name: 'Test',
    code: 'console.log(1)',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    id: 'tsk_1',
    title: 'Write Test Case',
    tag: 'My Company',
    intervals: [{ start: 1000, end: 2000 }],
    stoppedAt: 2000,
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

function makeList(overrides: Partial<Checklist> = {}): Checklist {
  return {
    id: 'chk_1',
    title: 'Release v1.0',
    subtasks: [{ id: 'sub_1', title: 'Test', done: false }],
    done: false,
    deadline: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note_1',
    title: 'Standup',
    body: 'Discuss the release plan.',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeSet(overrides: Partial<QueryParamSet> = {}): QueryParamSet {
  return {
    id: 'qps_1',
    name: 'Account record',
    base: 'https://org.crm4.dynamics.com/main.aspx',
    params: [
      { name: 'etn', value: 'account' },
      { name: 'pagetype', value: 'entityrecord' },
    ],
    hash: '',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeScorecard(overrides: Partial<Scorecard> = {}): Scorecard {
  return {
    id: 'scc_1',
    name: 'Jane Doe',
    categories: [
      { id: 'cat_1', name: 'Manual Testing', max: 10 },
      { id: 'cat_2', name: 'Automation', max: 15 },
    ],
    scores: { cat_1: 7, cat_2: 12 },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<ScorecardTemplate> = {}): ScorecardTemplate {
  return {
    id: 'tpl_1',
    name: 'QA Interview',
    categories: [
      { id: 'cat_1', name: 'Manual Testing', max: 10 },
      { id: 'cat_2', name: 'Automation', max: 15 },
    ],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('isSavedScript', () => {
  it('accepts a well-formed script and rejects junk', () => {
    expect(isSavedScript(makeScript())).toBe(true);
    expect(isSavedScript({ id: 'x' })).toBe(false);
    expect(isSavedScript(null)).toBe(false);
    expect(isSavedScript({ ...makeScript(), createdAt: 'nope' })).toBe(false);
  });
});

describe('script storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getScripts()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.SCRIPTS] = [makeScript(), { id: 'bad' }];
    expect(await getScripts()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertScript(makeScript());
    let all = await getScripts();
    expect(all).toHaveLength(1);

    all = await upsertScript(makeScript({ name: 'Renamed', updatedAt: 2 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.name).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertScript(makeScript());
    await upsertScript(makeScript({ id: 'scr_2' }));
    const remaining = await deleteScript('scr_1');
    expect(remaining.map((s) => s.id)).toEqual(['scr_2']);
  });

  it('serializes concurrent upserts so neither write is lost (race)', async () => {
    // Fire two upserts WITHOUT awaiting the first. Without the per-key lock both
    // read the empty base list and the second `set` clobbers the first — only
    // one script would survive. The lock makes the second op read the first's
    // committed write, so both persist.
    await Promise.all([
      upsertScript(makeScript({ id: 'scr_a' })),
      upsertScript(makeScript({ id: 'scr_b' })),
    ]);
    const all = await getScripts();
    expect(all.map((s) => s.id).sort()).toEqual(['scr_a', 'scr_b']);
  });
});

describe('isTimeEntry', () => {
  it('accepts well-formed entries (running, paused, done, and re-run children)', () => {
    expect(isTimeEntry(makeEntry())).toBe(true);
    expect(
      isTimeEntry(makeEntry({ intervals: [{ start: 1000, end: null }], stoppedAt: null }))
    ).toBe(true);
    expect(isTimeEntry(makeEntry({ tag: '', intervals: [] }))).toBe(true);
    expect(isTimeEntry(makeEntry({ parentId: 'tsk_root' }))).toBe(true);
    expect(isTimeEntry(makeEntry({ checklistId: 'chk_1' }))).toBe(true);
    expect(isTimeEntry(makeEntry({ checklistId: 'chk_1', subtaskId: 'sub_1' }))).toBe(true);
  });

  it('rejects junk and malformed fields', () => {
    expect(isTimeEntry({ id: 'x' })).toBe(false);
    expect(isTimeEntry(null)).toBe(false);
    expect(isTimeEntry(makeEntry({ intervals: [{ start: 'nope' } as never] }))).toBe(false);
    expect(isTimeEntry({ ...makeEntry(), stoppedAt: 'later' })).toBe(false);
    expect(isTimeEntry({ ...makeEntry(), intervals: 'not-an-array' })).toBe(false);
    expect(isTimeEntry({ ...makeEntry(), parentId: 123 })).toBe(false);
  });
});

describe('task storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getTasks()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.TASKS] = [makeEntry(), { id: 'bad' }];
    expect(await getTasks()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertTask(makeEntry());
    let all = await getTasks();
    expect(all).toHaveLength(1);

    all = await upsertTask(makeEntry({ title: 'Renamed', updatedAt: 3 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.title).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertTask(makeEntry());
    await upsertTask(makeEntry({ id: 'tsk_2' }));
    const remaining = await deleteTask('tsk_1');
    expect(remaining.map((t) => t.id)).toEqual(['tsk_2']);
  });
});

describe('isChecklist', () => {
  it('accepts well-formed checklists (with/without subtasks, deadline null or set)', () => {
    expect(isChecklist(makeList())).toBe(true);
    expect(isChecklist(makeList({ subtasks: [], done: true }))).toBe(true);
    expect(isChecklist(makeList({ deadline: 123456 }))).toBe(true);
  });

  it('rejects junk and malformed fields', () => {
    expect(isChecklist({ id: 'x' })).toBe(false);
    expect(isChecklist(null)).toBe(false);
    expect(isChecklist({ ...makeList(), subtasks: [{ id: 'sub_1', title: 'x' }] })).toBe(false);
    expect(isChecklist({ ...makeList(), done: 'nope' })).toBe(false);
    expect(isChecklist({ ...makeList(), deadline: 'soon' })).toBe(false);
  });
});

describe('checklist storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getChecklists()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.CHECKLISTS] = [makeList(), { id: 'bad' }];
    expect(await getChecklists()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertChecklist(makeList());
    let all = await getChecklists();
    expect(all).toHaveLength(1);

    all = await upsertChecklist(makeList({ title: 'Renamed', updatedAt: 3 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.title).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertChecklist(makeList());
    await upsertChecklist(makeList({ id: 'chk_2' }));
    const remaining = await deleteChecklist('chk_1');
    expect(remaining.map((c) => c.id)).toEqual(['chk_2']);
  });
});

describe('isNote', () => {
  it('accepts a well-formed note (incl. empty title/body) and rejects junk', () => {
    expect(isNote(makeNote())).toBe(true);
    expect(isNote(makeNote({ title: '', body: '' }))).toBe(true);
    expect(isNote({ id: 'x' })).toBe(false);
    expect(isNote(null)).toBe(false);
    expect(isNote({ ...makeNote(), body: 123 })).toBe(false);
  });
});

describe('note storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getNotes()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.NOTES] = [makeNote(), { id: 'bad' }];
    expect(await getNotes()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertNote(makeNote());
    let all = await getNotes();
    expect(all).toHaveLength(1);

    all = await upsertNote(makeNote({ title: 'Renamed', updatedAt: 3 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.title).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertNote(makeNote());
    await upsertNote(makeNote({ id: 'note_2' }));
    const remaining = await deleteNote('note_1');
    expect(remaining.map((n) => n.id)).toEqual(['note_2']);
  });
});

describe('isQueryParamSet', () => {
  it('accepts a well-formed set and rejects junk', () => {
    expect(isQueryParamSet(makeSet())).toBe(true);
    expect(isQueryParamSet({ ...makeSet(), params: [{ name: 'a' }] })).toBe(false);
    expect(isQueryParamSet({ ...makeSet(), base: 5 })).toBe(false);
    expect(isQueryParamSet(null)).toBe(false);
  });
});

describe('query param set storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getQueryParamSets()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.QUERY_PARAM_SETS] = [makeSet(), { id: 'bad' }];
    expect(await getQueryParamSets()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertQueryParamSet(makeSet());
    let all = await getQueryParamSets();
    expect(all).toHaveLength(1);

    all = await upsertQueryParamSet(makeSet({ name: 'Renamed', updatedAt: 3 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.name).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertQueryParamSet(makeSet());
    await upsertQueryParamSet(makeSet({ id: 'qps_2' }));
    const remaining = await deleteQueryParamSet('qps_1');
    expect(remaining.map((s) => s.id)).toEqual(['qps_2']);
  });

  it('saveQueryParamSets fully overwrites the stored list', async () => {
    await upsertQueryParamSet(makeSet());
    await saveQueryParamSets([makeSet({ id: 'qps_new', name: 'New' })]);
    const all = await getQueryParamSets();
    expect(all.map((s) => s.id)).toEqual(['qps_new']);
  });

  it('saveQueryParamSets can clear the stored list', async () => {
    await upsertQueryParamSet(makeSet());
    await saveQueryParamSets([]);
    expect(await getQueryParamSets()).toEqual([]);
  });
});

describe('isScorecard', () => {
  it('accepts a well-formed scorecard and rejects junk', () => {
    expect(isScorecard(makeScorecard())).toBe(true);
    expect(isScorecard({ ...makeScorecard(), categories: [{ id: 'x' }] })).toBe(false);
    expect(isScorecard({ ...makeScorecard(), scores: { cat_1: 'seven' } })).toBe(false);
    expect(isScorecard({ ...makeScorecard(), name: 5 })).toBe(false);
    expect(isScorecard(null)).toBe(false);
  });
});

describe('scorecard storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getScorecards()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.SCORECARDS] = [makeScorecard(), { id: 'bad' }];
    expect(await getScorecards()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertScorecard(makeScorecard());
    let all = await getScorecards();
    expect(all).toHaveLength(1);

    all = await upsertScorecard(makeScorecard({ name: 'Renamed', updatedAt: 3 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.name).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertScorecard(makeScorecard());
    await upsertScorecard(makeScorecard({ id: 'scc_2' }));
    const remaining = await deleteScorecard('scc_1');
    expect(remaining.map((s) => s.id)).toEqual(['scc_2']);
  });
});

describe('isScorecardTemplate', () => {
  it('accepts a well-formed template and rejects junk', () => {
    expect(isScorecardTemplate(makeTemplate())).toBe(true);
    expect(isScorecardTemplate({ ...makeTemplate(), categories: [{ id: 'x' }] })).toBe(false);
    expect(isScorecardTemplate({ ...makeTemplate(), name: 5 })).toBe(false);
    // Shape-only, like isScorecard — an extra `scores` field (as on a real
    // Scorecard) is simply ignored, not rejected.
    expect(isScorecardTemplate({ ...makeScorecard(), id: 'tpl_1' })).toBe(true);
    expect(isScorecardTemplate(null)).toBe(false);
  });
});

describe('scorecard template storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getScorecardTemplates()).toEqual([]);
  });

  it('drops corrupt entries on read', async () => {
    store[STORAGE_KEYS.SCORECARD_TEMPLATES] = [makeTemplate(), { id: 'bad' }];
    expect(await getScorecardTemplates()).toHaveLength(1);
  });

  it('upserts (insert then update) by id', async () => {
    await upsertScorecardTemplate(makeTemplate());
    let all = await getScorecardTemplates();
    expect(all).toHaveLength(1);

    all = await upsertScorecardTemplate(makeTemplate({ name: 'Renamed', updatedAt: 3 }));
    expect(all).toHaveLength(1);
    expect(all[0]!.name).toBe('Renamed');
  });

  it('deletes by id', async () => {
    await upsertScorecardTemplate(makeTemplate());
    await upsertScorecardTemplate(makeTemplate({ id: 'tpl_2' }));
    const remaining = await deleteScorecardTemplate('tpl_1');
    expect(remaining.map((t) => t.id)).toEqual(['tpl_2']);
  });
});

describe('value profiles storage', () => {
  function mk(over: Partial<ValueProfile> = {}): ValueProfile {
    return {
      id: 'prof_1',
      name: 'Locale',
      target: 'local',
      key: 'localeKey',
      values: ['en_GB'],
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      ...over,
    };
  }

  it('isValueProfile rejects corrupt / foreign data', () => {
    expect(isValueProfile(mk())).toBe(true);
    expect(isValueProfile(mk({ target: 'nope' as ValueProfile['target'] }))).toBe(false);
    expect(isValueProfile({ ...mk(), values: [1, 2] })).toBe(false);
    expect(isValueProfile({ ...mk(), enabled: 'yes' })).toBe(false);
    expect(isValueProfile(null)).toBe(false);
    // Optional fields must still be the right type when present.
    expect(isValueProfile({ ...mk(), path: 5 })).toBe(false);
    expect(isValueProfile({ ...mk(), prefix: '"', suffix: '"' })).toBe(true);
  });

  it('returns [] when nothing is stored, and drops invalid entries', async () => {
    expect(await getProfiles()).toEqual([]);
    store[STORAGE_KEYS.PROFILES] = [mk({ id: 'good' }), { junk: true }];
    expect((await getProfiles()).map((p) => p.id)).toEqual(['good']);
  });

  it('upserts by id and deletes', async () => {
    await upsertProfileStored(mk({ id: 'a' }));
    await upsertProfileStored(mk({ id: 'b', name: 'Flag' }));
    expect((await getProfiles()).map((p) => p.id)).toEqual(['a', 'b']);

    await upsertProfileStored(mk({ id: 'a', name: 'Renamed' }));
    const afterUpdate = await getProfiles();
    expect(afterUpdate).toHaveLength(2); // replaced, not appended
    expect(afterUpdate.find((p) => p.id === 'a')?.name).toBe('Renamed');

    const afterDelete = await deleteProfile('a');
    expect(afterDelete.map((p) => p.id)).toEqual(['b']);
    expect((await getProfiles()).map((p) => p.id)).toEqual(['b']);
  });

  it('saveProfiles fully overwrites the stored list', async () => {
    await upsertProfileStored(mk({ id: 'a' }));
    await saveProfiles([mk({ id: 'new', name: 'New' })]);
    const all = await getProfiles();
    expect(all.map((p) => p.id)).toEqual(['new']);
  });

  it('saveProfiles can clear the stored list', async () => {
    await upsertProfileStored(mk({ id: 'a' }));
    await saveProfiles([]);
    expect(await getProfiles()).toEqual([]);
  });
});

describe('account storage', () => {
  function mk(over: Partial<Account> = {}): Account {
    return {
      id: 'acct_1',
      name: 'My Site',
      address: 'https://sub.x.com',
      username: 'sss@ss.com',
      useDefaultPassword: false,
      encryptedPassword: { ciphertext: 'abc', iv: 'def' },
      usernameField: { kind: 'css', query: '#username' },
      passwordField: { kind: 'css', query: '#password' },
      loginButton: { kind: 'css', query: '#login' },
      createdAt: 1,
      updatedAt: 1,
      ...over,
    };
  }

  it('isAccount rejects corrupt / foreign data', () => {
    expect(isAccount(mk())).toBe(true);
    expect(isAccount({ ...mk(), usernameField: { kind: 'html', query: 'x' } })).toBe(false);
    expect(isAccount({ ...mk(), useDefaultPassword: 'yes' })).toBe(false);
    expect(isAccount({ ...mk(), encryptedPassword: { ciphertext: 'x' } })).toBe(false);
    expect(isAccount(null)).toBe(false);
    // useDefaultPassword accounts legitimately have no encryptedPassword at all.
    expect(isAccount({ ...mk(), encryptedPassword: undefined })).toBe(true);
  });

  it('isAccount accepts a valid group and rejects a non-string one', () => {
    expect(isAccount({ ...mk(), group: 'Group A' })).toBe(true);
    expect(isAccount({ ...mk(), group: undefined })).toBe(true);
    expect(isAccount({ ...mk(), group: 42 })).toBe(false);
  });

  it('isAccount accepts a valid description and rejects a non-string one', () => {
    expect(isAccount({ ...mk(), description: 'Staging login' })).toBe(true);
    expect(isAccount({ ...mk(), description: undefined })).toBe(true);
    expect(isAccount({ ...mk(), description: 42 })).toBe(false);
  });

  it('isAccount accepts an account with no OTP fields (pre-existing accounts)', () => {
    expect(isAccount(mk())).toBe(true);
  });

  it('isAccount accepts valid OTP fields and rejects malformed ones', () => {
    expect(
      isAccount({
        ...mk(),
        useDefaultOtp: false,
        otpField: { kind: 'css', query: '#otp' },
        confirmOtpButton: { kind: 'css', query: '#confirm-otp' },
        encryptedOtp: { ciphertext: 'abc', iv: 'def' },
      })
    ).toBe(true);
    expect(isAccount({ ...mk(), useDefaultOtp: 'yes' })).toBe(false);
    expect(isAccount({ ...mk(), otpField: { kind: 'html', query: 'x' } })).toBe(false);
    expect(isAccount({ ...mk(), confirmOtpButton: { kind: 'html', query: 'x' } })).toBe(false);
    expect(isAccount({ ...mk(), encryptedOtp: { ciphertext: 'x' } })).toBe(false);
  });

  it('isAccount accepts valid stepDelays and rejects malformed ones', () => {
    expect(
      isAccount({
        ...mk(),
        stepDelays: [{ id: 'd1', step: 'username', position: 'before', seconds: 1.5 }],
      })
    ).toBe(true);
    expect(isAccount({ ...mk(), stepDelays: undefined })).toBe(true);
    expect(isAccount({ ...mk(), stepDelays: 'nope' })).toBe(false);
    expect(
      isAccount({
        ...mk(),
        stepDelays: [{ id: 'd1', step: 'bogus', position: 'before', seconds: 1 }],
      })
    ).toBe(false);
    expect(
      isAccount({
        ...mk(),
        stepDelays: [{ id: 'd1', step: 'username', position: 'sideways', seconds: 1 }],
      })
    ).toBe(false);
    expect(
      isAccount({
        ...mk(),
        stepDelays: [{ id: 'd1', step: 'username', position: 'before', seconds: '1' }],
      })
    ).toBe(false);
  });

  it('returns [] when nothing is stored, and drops invalid entries', async () => {
    expect(await getAccounts()).toEqual([]);
    store[STORAGE_KEYS.ACCOUNTS] = [mk({ id: 'good' }), { junk: true }];
    expect((await getAccounts()).map((a) => a.id)).toEqual(['good']);
  });

  it('upserts by id and deletes', async () => {
    await upsertAccountStored(mk({ id: 'a' }));
    await upsertAccountStored(mk({ id: 'b', name: 'Other' }));
    expect((await getAccounts()).map((a) => a.id)).toEqual(['a', 'b']);

    await upsertAccountStored(mk({ id: 'a', name: 'Renamed' }));
    const afterUpdate = await getAccounts();
    expect(afterUpdate).toHaveLength(2);
    expect(afterUpdate.find((a) => a.id === 'a')?.name).toBe('Renamed');

    const afterDelete = await deleteAccount('a');
    expect(afterDelete.map((a) => a.id)).toEqual(['b']);
    expect((await getAccounts()).map((a) => a.id)).toEqual(['b']);
  });

  it('saveAccounts fully overwrites the stored list', async () => {
    await upsertAccountStored(mk({ id: 'a' }));
    await saveAccounts([mk({ id: 'new', name: 'New' })]);
    expect((await getAccounts()).map((a) => a.id)).toEqual(['new']);
  });
});

describe('default password storage', () => {
  function mk(over: Partial<DefaultPasswordRecord> = {}): DefaultPasswordRecord {
    return { encryptedPassword: { ciphertext: 'abc', iv: 'def' }, updatedAt: 1, ...over };
  }

  it('isDefaultPasswordRecord rejects corrupt / foreign data', () => {
    expect(isDefaultPasswordRecord(mk())).toBe(true);
    expect(isDefaultPasswordRecord({ ...mk(), encryptedPassword: 'nope' })).toBe(false);
    expect(isDefaultPasswordRecord(null)).toBe(false);
  });

  it('returns undefined when nothing is stored', async () => {
    expect(await getDefaultPasswordRecord()).toBeUndefined();
  });

  it('sets, reads, and clears the record', async () => {
    await setDefaultPasswordRecord(mk());
    expect(await getDefaultPasswordRecord()).toEqual(mk());
    await clearDefaultPasswordRecord();
    expect(await getDefaultPasswordRecord()).toBeUndefined();
  });
});

describe('default OTP storage', () => {
  function mk(over: Partial<DefaultOtpRecord> = {}): DefaultOtpRecord {
    return { encryptedOtp: { ciphertext: 'abc', iv: 'def' }, updatedAt: 1, ...over };
  }

  it('isDefaultOtpRecord rejects corrupt / foreign data', () => {
    expect(isDefaultOtpRecord(mk())).toBe(true);
    expect(isDefaultOtpRecord({ ...mk(), encryptedOtp: 'nope' })).toBe(false);
    expect(isDefaultOtpRecord(null)).toBe(false);
  });

  it('returns undefined when nothing is stored', async () => {
    expect(await getDefaultOtpRecord()).toBeUndefined();
  });

  it('sets, reads, and clears the record', async () => {
    await setDefaultOtpRecord(mk());
    expect(await getDefaultOtpRecord()).toEqual(mk());
    await clearDefaultOtpRecord();
    expect(await getDefaultOtpRecord()).toBeUndefined();
  });
});

describe('accounts security config storage', () => {
  function mk(over: Partial<AccountsSecurityConfig> = {}): AccountsSecurityConfig {
    return {
      salt: 'c2FsdA==',
      pinCheck: { ciphertext: 'abc', iv: 'def' },
      sessionMinutes: 30,
      updatedAt: 1,
      ...over,
    };
  }

  it('isAccountsSecurityConfig rejects corrupt / foreign data', () => {
    expect(isAccountsSecurityConfig(mk())).toBe(true);
    expect(isAccountsSecurityConfig({ ...mk(), sessionMinutes: '30' })).toBe(false);
    expect(isAccountsSecurityConfig(null)).toBe(false);
  });

  it('returns undefined when no PIN has been set up', async () => {
    expect(await getAccountsSecurityConfig()).toBeUndefined();
  });

  it('sets and reads the config', async () => {
    await setAccountsSecurityConfig(mk());
    expect(await getAccountsSecurityConfig()).toEqual(mk());
  });
});

describe('accounts group order storage', () => {
  it('returns [] when nothing is stored', async () => {
    expect(await getAccountsGroupOrder()).toEqual([]);
  });

  it('sets and reads the order', async () => {
    await setAccountsGroupOrder(['Group B', 'Group A']);
    expect(await getAccountsGroupOrder()).toEqual(['Group B', 'Group A']);
  });

  it('falls back to [] for corrupt stored data', async () => {
    store[STORAGE_KEYS.ACCOUNTS_GROUP_ORDER] = { not: 'an array' };
    expect(await getAccountsGroupOrder()).toEqual([]);

    store[STORAGE_KEYS.ACCOUNTS_GROUP_ORDER] = ['Group A', 42];
    expect(await getAccountsGroupOrder()).toEqual([]);
  });
});

describe('prefs storage', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await getPrefs()).toEqual(DEFAULT_PREFS);
  });

  it('merges valid stored fields and falls back on corrupt ones', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'large' };
    expect((await getPrefs()).fontSize).toBe('large');

    store[STORAGE_KEYS.PREFS] = { fontSize: 'xlarge' };
    expect((await getPrefs()).fontSize).toBe('xlarge');

    store[STORAGE_KEYS.PREFS] = { fontSize: 'enormous' };
    expect((await getPrefs()).fontSize).toBe(DEFAULT_PREFS.fontSize);
  });

  it('reads a manual fontScale, clamped to the slider bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', fontScale: 1.25 };
    expect((await getPrefs()).fontScale).toBe(1.25);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', fontScale: 99 };
    expect((await getPrefs()).fontScale).toBe(1.7); // FONT_SCALE_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', fontScale: 0.1 };
    expect((await getPrefs()).fontScale).toBe(0.6); // FONT_SCALE_MIN
  });

  it('omits fontScale when absent or non-numeric', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).fontScale).toBeUndefined();

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', fontScale: 'big' };
    expect((await getPrefs()).fontScale).toBeUndefined();
  });

  it('round-trips through savePrefs (preset and manual scale)', async () => {
    // getPrefs always fills every bounded-number field with its default when
    // absent from storage, so a saved prefs object without them reads back
    // with the rest of DEFAULT_PREFS alongside the one field actually saved.
    await savePrefs({ fontSize: 'small' });
    expect(await getPrefs()).toEqual({ ...DEFAULT_PREFS, fontSize: 'small' });

    await savePrefs({ fontSize: 'large', fontScale: 1.4 });
    expect(await getPrefs()).toEqual({ ...DEFAULT_PREFS, fontSize: 'large', fontScale: 1.4 });
  });

  it('reads a stored findTimeoutSeconds, clamped and rounded to the bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', findTimeoutSeconds: 25 };
    expect((await getPrefs()).findTimeoutSeconds).toBe(25);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', findTimeoutSeconds: 9999 };
    expect((await getPrefs()).findTimeoutSeconds).toBe(120); // FIND_TIMEOUT_SECONDS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', findTimeoutSeconds: 0 };
    expect((await getPrefs()).findTimeoutSeconds).toBe(1); // FIND_TIMEOUT_SECONDS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).findTimeoutSeconds).toBe(10); // default
  });

  it('reads valid tagColors and drops malformed / out-of-range entries', async () => {
    store[STORAGE_KEYS.PREFS] = {
      fontSize: 'medium',
      tagColors: { Work: 3, Home: 0, Bad: 99, Neg: -1, NaNy: 'x' },
    };
    expect((await getPrefs()).tagColors).toEqual({ Work: 3, Home: 0 });

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).tagColors).toBeUndefined();
  });

  it('reads a stored hudSeconds, clamped and rounded to the bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', hudSeconds: 5 };
    expect((await getPrefs()).hudSeconds).toBe(5);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', hudSeconds: 999 };
    expect((await getPrefs()).hudSeconds).toBe(60); // HUD_SECONDS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', hudSeconds: 0 };
    expect((await getPrefs()).hudSeconds).toBe(1); // HUD_SECONDS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', hudSeconds: 4.6 };
    expect((await getPrefs()).hudSeconds).toBe(5); // rounded
  });

  it('reads a stored loginPrefillDelaySeconds, clamped and rounded to the bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', loginPrefillDelaySeconds: 5 };
    expect((await getPrefs()).loginPrefillDelaySeconds).toBe(5);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', loginPrefillDelaySeconds: 999 };
    expect((await getPrefs()).loginPrefillDelaySeconds).toBe(30); // LOGIN_PREFILL_DELAY_SECONDS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', loginPrefillDelaySeconds: -5 };
    expect((await getPrefs()).loginPrefillDelaySeconds).toBe(0); // LOGIN_PREFILL_DELAY_SECONDS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).loginPrefillDelaySeconds).toBe(0); // default
  });

  it('reads a stored locatorAddedConfirmSeconds, clamped and rounded to the bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', locatorAddedConfirmSeconds: 5 };
    expect((await getPrefs()).locatorAddedConfirmSeconds).toBe(5);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', locatorAddedConfirmSeconds: 999 };
    expect((await getPrefs()).locatorAddedConfirmSeconds).toBe(10); // LOCATOR_ADDED_CONFIRM_SECONDS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', locatorAddedConfirmSeconds: 0 };
    expect((await getPrefs()).locatorAddedConfirmSeconds).toBe(1); // LOCATOR_ADDED_CONFIRM_SECONDS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).locatorAddedConfirmSeconds).toBe(2); // default
  });

  it('reads autoReloadOnChange, defaulting to absent (off)', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).autoReloadOnChange).toBeUndefined();

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', autoReloadOnChange: true };
    expect((await getPrefs()).autoReloadOnChange).toBe(true);

    // A non-boolean is ignored rather than coerced.
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', autoReloadOnChange: 'yes' };
    expect((await getPrefs()).autoReloadOnChange).toBeUndefined();
  });

  it('reads pinnedTools: dedupes and caps at MAX_PINNED_TOOLS', async () => {
    // This layer only checks shape (string, non-empty, deduped, capped) — not
    // whether an entry is still a real ToolKey. That check is deliberately
    // done by the sidepanel's validPinnedTools (shared/tools.test.ts), not
    // here, so the service worker's bundle never needs a value import of the
    // TOOLS registry (see the comment on readPinnedTools).
    store[STORAGE_KEYS.PREFS] = {
      fontSize: 'medium',
      pinnedTools: ['bypass', 'bypass', 'measure', 'color', 'a11y', 'font', 'assert'],
    };
    expect((await getPrefs()).pinnedTools).toEqual(['bypass', 'measure', 'color', 'a11y', 'font']);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).pinnedTools).toBeUndefined();

    // A non-array is ignored rather than coerced.
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', pinnedTools: 'bypass' };
    expect((await getPrefs()).pinnedTools).toBeUndefined();
  });

  it('falls back to the default hudSeconds when absent or non-numeric', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).hudSeconds).toBe(3);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', hudSeconds: 'soon' };
    expect((await getPrefs()).hudSeconds).toBe(3);
  });

  it('reads a stored accountTooltipDelaySeconds, clamped and rounded to the bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', accountTooltipDelaySeconds: 5 };
    expect((await getPrefs()).accountTooltipDelaySeconds).toBe(5);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', accountTooltipDelaySeconds: 999 };
    expect((await getPrefs()).accountTooltipDelaySeconds).toBe(10); // ACCOUNT_TOOLTIP_DELAY_SECONDS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', accountTooltipDelaySeconds: 0 };
    expect((await getPrefs()).accountTooltipDelaySeconds).toBe(1); // ACCOUNT_TOOLTIP_DELAY_SECONDS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', accountTooltipDelaySeconds: 2.6 };
    expect((await getPrefs()).accountTooltipDelaySeconds).toBe(3); // rounded

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).accountTooltipDelaySeconds).toBe(2); // default

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', accountTooltipDelaySeconds: 'soon' };
    expect((await getPrefs()).accountTooltipDelaySeconds).toBe(2); // non-numeric ignored
  });

  it('reads maxPinnedTools, clamped and rounded to the bounds, and caps pinnedTools accordingly', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', maxPinnedTools: 3 };
    expect((await getPrefs()).maxPinnedTools).toBe(3);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', maxPinnedTools: 999 };
    expect((await getPrefs()).maxPinnedTools).toBe(10); // MAX_PINNED_TOOLS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', maxPinnedTools: 0 };
    expect((await getPrefs()).maxPinnedTools).toBe(1); // MAX_PINNED_TOOLS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).maxPinnedTools).toBe(5); // default

    // A lowered cap trims pinnedTools to match, using the RESOLVED
    // maxPinnedTools for this read — not the hardcoded default — as the cap.
    store[STORAGE_KEYS.PREFS] = {
      fontSize: 'medium',
      maxPinnedTools: 2,
      pinnedTools: ['bypass', 'measure', 'color', 'a11y'],
    };
    expect((await getPrefs()).pinnedTools).toEqual(['bypass', 'measure']);
  });

  it('reads a stored navigateTimeoutSeconds, clamped and rounded to the bounds', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', navigateTimeoutSeconds: 45 };
    expect((await getPrefs()).navigateTimeoutSeconds).toBe(45);

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', navigateTimeoutSeconds: 9999 };
    expect((await getPrefs()).navigateTimeoutSeconds).toBe(120); // NAVIGATE_TIMEOUT_SECONDS_MAX

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', navigateTimeoutSeconds: 0 };
    expect((await getPrefs()).navigateTimeoutSeconds).toBe(5); // NAVIGATE_TIMEOUT_SECONDS_MIN

    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
    expect((await getPrefs()).navigateTimeoutSeconds).toBe(20); // default
  });

  it('reads the remaining bounded prefs, clamped and defaulted correctly', async () => {
    const cases: {
      field:
        | 'tabOrderMaxStops'
        | 'matchHighlightMax'
        | 'logicalNamesMax'
        | 'randomNumberLengthDefault'
        | 'siteDataConfirmSeconds'
        | 'accountLoginErrorDisplaySeconds'
        | 'accountApplyResultDisplaySeconds'
        | 'notesAutosaveMs';
      min: number;
      max: number;
      def: number;
    }[] = [
      { field: 'tabOrderMaxStops', min: 50, max: 2000, def: 500 },
      { field: 'matchHighlightMax', min: 10, max: 1000, def: 200 },
      { field: 'logicalNamesMax', min: 50, max: 2000, def: 500 },
      { field: 'randomNumberLengthDefault', min: 1, max: 32, def: 10 },
      { field: 'siteDataConfirmSeconds', min: 1, max: 10, def: 3 },
      { field: 'accountLoginErrorDisplaySeconds', min: 2, max: 30, def: 5 },
      { field: 'accountApplyResultDisplaySeconds', min: 2, max: 30, def: 5 },
      { field: 'notesAutosaveMs', min: 300, max: 5000, def: 1200 },
    ];

    for (const { field, min, max, def } of cases) {
      store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', [field]: 999_999 };
      expect((await getPrefs())[field], field).toBe(max);

      store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', [field]: -1 };
      expect((await getPrefs())[field], field).toBe(min);

      store[STORAGE_KEYS.PREFS] = { fontSize: 'medium' };
      expect((await getPrefs())[field], field).toBe(def);
    }
  });
});

describe('prefs format version (random-number default 5 → 10)', () => {
  it('reads a v1 (unversioned) 5 as the old auto-saved default and upgrades it to 10', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', randomNumberLengthDefault: 5 };
    expect((await getPrefs()).randomNumberLengthDefault).toBe(10);
  });

  it('keeps any other v1 value the user picked', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'medium', randomNumberLengthDefault: 7 };
    expect((await getPrefs()).randomNumberLengthDefault).toBe(7);
  });

  it('keeps a deliberate 5 once saved under the current version', async () => {
    await savePrefs({ ...DEFAULT_PREFS, randomNumberLengthDefault: 5 });
    expect((store[STORAGE_KEYS.PREFS] as { prefsVersion?: number }).prefsVersion).toBe(
      PREFS_VERSION
    );
    expect((await getPrefs()).randomNumberLengthDefault).toBe(5);
  });

  it('accepts the X-Small font preset', async () => {
    store[STORAGE_KEYS.PREFS] = { fontSize: 'xsmall' };
    expect((await getPrefs()).fontSize).toBe('xsmall');
  });
});
