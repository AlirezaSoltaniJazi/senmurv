import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGE_TYPES } from '@/shared/constants';
import { encryptSecret, setUpPin } from '@/shared/crypto';
import type { Account } from '@/shared/types';
import { chromeMock, store } from '../setup';
import '@/background/service-worker';

interface Response {
  ok: boolean;
  value?: unknown;
  error?: string;
}

/** The side panel, as a runtime message sender — the only sender the hub serves. */
const PANEL_SENDER = {
  id: 'test-extension',
  url: 'chrome-extension://test/src/sidepanel/index.html',
};

/** Dispatch a runtime message and resolve with the handler's sendResponse value. */
function send(message: unknown, sender: object = PANEL_SENDER): Promise<Response | undefined> {
  return new Promise((resolve) => {
    const results = chromeMock.runtime.onMessage.dispatch(message, sender, (resp: Response) =>
      resolve(resp)
    );
    if (!results.some((r) => r === true)) resolve(undefined);
  });
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Repeatedly dispatch tabs.onUpdated("complete") until navigateAndWaitForLoad's
 *  listener (registered asynchronously, after real crypto awaits) picks it up. */
async function completeNavigation(tabId = 1, attempts = 20): Promise<void> {
  for (let i = 0; i < attempts; i += 1) {
    chromeMock.tabs.onUpdated.dispatch(tabId, { status: 'complete' });
    await flush();
  }
}

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acct_1',
    name: 'My Site',
    address: 'https://sub.x.com',
    username: 'sss@ss.com',
    useDefaultPassword: false,
    usernameField: { kind: 'css', query: '#username' },
    passwordField: { kind: 'css', query: '#password' },
    loginButton: { kind: 'css', query: '#login' },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  chromeMock.tabs.query.mockResolvedValue([{ id: 1, url: 'https://example.com', active: true }]);
  chromeMock.scripting.executeScript.mockResolvedValue([{ result: { ok: true } }]);
});

describe('GET_ACCOUNTS_LOCK_STATE / SET_ACCOUNTS_PIN / UNLOCK_ACCOUNTS / LOCK_ACCOUNTS', () => {
  it('reports locked with no PIN set initially', async () => {
    const res = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE });
    expect(res).toEqual({
      ok: true,
      value: { isPinSet: false, isUnlocked: false, sessionMinutes: 30 },
    });
  });

  it('is unlocked immediately after SET_ACCOUNTS_PIN', async () => {
    const setRes = await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 45 },
    });
    expect(setRes).toEqual({ ok: true, value: undefined });

    const state = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE });
    expect(state).toEqual({
      ok: true,
      value: { isPinSet: true, isUnlocked: true, sessionMinutes: 45 },
    });
  });

  it('LOCK_ACCOUNTS then UNLOCK_ACCOUNTS with the wrong PIN fails, with the right PIN succeeds', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });

    const wrong = await send({ type: MESSAGE_TYPES.UNLOCK_ACCOUNTS, payload: { pin: '000000' } });
    expect(wrong).toMatchObject({ ok: false, error: 'Incorrect PIN.' });

    const right = await send({ type: MESSAGE_TYPES.UNLOCK_ACCOUNTS, payload: { pin: '123456' } });
    expect(right).toEqual({ ok: true, value: undefined });
  });

  it('refuses to replace an existing PIN, so stored secrets stay decryptable', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    const again = await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '654321', sessionMinutes: 30 },
    });
    expect(again).toMatchObject({ ok: false, error: 'A PIN is already set — use Change PIN.' });

    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });
    const original = await send({
      type: MESSAGE_TYPES.UNLOCK_ACCOUNTS,
      payload: { pin: '123456' },
    });
    expect(original).toEqual({ ok: true, value: undefined });
  });

  it('rejects a PIN shorter than 6 digits or longer than 15, and never sets one up', async () => {
    const tooShort = await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '12345', sessionMinutes: 30 },
    });
    expect(tooShort).toMatchObject({
      ok: false,
      error: 'PIN must be 6-15 digits.',
      code: 'errors:accounts.pinLength',
      vars: { min: 6, max: 15 },
    });

    const tooLong = await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '1234567890123456', sessionMinutes: 30 },
    });
    expect(tooLong).toMatchObject({ ok: false, error: 'PIN must be 6-15 digits.' });

    const state = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE });
    expect(state).toMatchObject({ ok: true, value: { isPinSet: false } });
  });

  it('accepts PINs at the 6 and 15 digit boundaries', async () => {
    const min = await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    expect(min).toEqual({ ok: true, value: undefined });

    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });
    await send({ type: MESSAGE_TYPES.UNLOCK_ACCOUNTS, payload: { pin: '123456' } });

    const max = await send({
      type: MESSAGE_TYPES.CHANGE_ACCOUNTS_PIN,
      payload: { currentPin: '123456', newPin: '123456789012345' },
    });
    expect(max).toEqual({ ok: true, value: undefined });
  });
});

describe('SET_ACCOUNTS_SESSION_MINUTES', () => {
  it('updates and clamps the session length', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    const res = await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_SESSION_MINUTES,
      payload: { minutes: 500 },
    });
    expect(res).toEqual({ ok: true, value: undefined });
    const state = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE });
    expect((state as Response).value).toMatchObject({ sessionMinutes: 360 });
  });
});

describe('GET_ACCOUNTS / SAVE_ACCOUNT / DELETE_ACCOUNT', () => {
  it('returns [] when nothing is stored', async () => {
    const res = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS });
    expect(res).toEqual({ ok: true, value: [] });
  });

  it('rejects saving a password while locked', async () => {
    const draft = {
      id: 'acct_1',
      name: 'My Site',
      address: 'sub.x.com',
      username: 'sss@ss.com',
      useDefaultPassword: false,
      newPassword: 'hunter2',
      usernameField: { kind: 'css', query: '#username' },
      passwordField: { kind: 'css', query: '#password' },
      loginButton: { kind: 'css', query: '#login' },
    };
    const res = await send({ type: MESSAGE_TYPES.SAVE_ACCOUNT, payload: { account: draft } });
    expect(res).toMatchObject({ ok: false });
  });

  it('saves an account with its own password once unlocked, and never stores it in plaintext', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    const draft = {
      id: 'acct_1',
      name: 'My Site',
      address: 'sub.x.com',
      username: 'sss@ss.com',
      useDefaultPassword: false,
      newPassword: 'hunter2',
      usernameField: { kind: 'css', query: '#username' },
      passwordField: { kind: 'css', query: '#password' },
      loginButton: { kind: 'css', query: '#login' },
    };
    const res = await send({ type: MESSAGE_TYPES.SAVE_ACCOUNT, payload: { account: draft } });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.address).toBe('https://sub.x.com');
    expect(accounts[0]?.encryptedPassword?.ciphertext).toBeDefined();
    expect(JSON.stringify(store)).not.toContain('hunter2');
  });

  it('saves an account with useDefaultPassword and no password of its own', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    const draft = {
      id: 'acct_1',
      name: 'My Site',
      address: 'sub.x.com',
      username: 'sss@ss.com',
      useDefaultPassword: true,
      usernameField: { kind: 'css', query: '#username' },
      passwordField: { kind: 'css', query: '#password' },
      loginButton: { kind: 'css', query: '#login' },
    };
    const res = await send({ type: MESSAGE_TYPES.SAVE_ACCOUNT, payload: { account: draft } });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts[0]?.encryptedPassword).toBeUndefined();
  });

  it('saves an account with a group and a description', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    const draft = {
      id: 'acct_1',
      name: 'My Site',
      address: 'sub.x.com',
      username: 'sss@ss.com',
      useDefaultPassword: true,
      group: 'Group A',
      description: 'Staging login',
      usernameField: { kind: 'css', query: '#username' },
      passwordField: { kind: 'css', query: '#password' },
      loginButton: { kind: 'css', query: '#login' },
    };
    const res = await send({ type: MESSAGE_TYPES.SAVE_ACCOUNT, payload: { account: draft } });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts[0]?.group).toBe('Group A');
    expect(accounts[0]?.description).toBe('Staging login');
  });

  it('deletes an account by id', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    await send({
      type: MESSAGE_TYPES.SAVE_ACCOUNT,
      payload: {
        account: {
          id: 'acct_1',
          name: 'My Site',
          address: 'sub.x.com',
          username: 'sss@ss.com',
          useDefaultPassword: true,
          usernameField: { kind: 'css', query: '#username' },
          passwordField: { kind: 'css', query: '#password' },
          loginButton: { kind: 'css', query: '#login' },
        },
      },
    });
    const res = await send({ type: MESSAGE_TYPES.DELETE_ACCOUNT, payload: { id: 'acct_1' } });
    expect(res).toEqual({ ok: true, value: [] });
  });
});

describe('DUPLICATE_ACCOUNT', () => {
  it('clones a saved account, including its encrypted password, without needing to unlock', async () => {
    const encryptedPassword = { ciphertext: 'abc', iv: 'def' };
    store['senmurv:accounts'] = [makeAccount({ id: 'acct_1', name: 'My Site', encryptedPassword })];

    const res = await send({ type: MESSAGE_TYPES.DUPLICATE_ACCOUNT, payload: { id: 'acct_1' } });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts).toHaveLength(2);
    const clone = accounts.find((a) => a.id !== 'acct_1');
    expect(clone?.name).toBe('My Site (2)');
    expect(clone?.encryptedPassword).toEqual(encryptedPassword);
  });

  it('errors for an id that does not exist', async () => {
    const res = await send({ type: MESSAGE_TYPES.DUPLICATE_ACCOUNT, payload: { id: 'nope' } });
    expect(res).toMatchObject({
      ok: false,
      error: 'Account not found — it may have been deleted.',
    });
  });
});

describe('RENAME_GROUP', () => {
  it('renames the group across every account carrying it, without needing to unlock', async () => {
    store['senmurv:accounts'] = [
      makeAccount({ id: 'acct_1', group: 'Group A' }),
      makeAccount({ id: 'acct_2', group: 'Group A' }),
      makeAccount({ id: 'acct_3', group: 'Group B' }),
    ];

    const res = await send({
      type: MESSAGE_TYPES.RENAME_GROUP,
      payload: { from: 'Group A', to: 'Renamed' },
    });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts.find((a) => a.id === 'acct_1')?.group).toBe('Renamed');
    expect(accounts.find((a) => a.id === 'acct_2')?.group).toBe('Renamed');
    expect(accounts.find((a) => a.id === 'acct_3')?.group).toBe('Group B');
    expect(store['senmurv:accounts']).toEqual(accounts);
  });

  it('is a no-op for the Default bucket and for a blank/unchanged/reserved new name', async () => {
    const original = [makeAccount({ id: 'acct_1' })]; // ungrouped -> Default
    store['senmurv:accounts'] = original;

    const res = await send({
      type: MESSAGE_TYPES.RENAME_GROUP,
      payload: { from: 'Default', to: 'Renamed' },
    });
    expect(res).toEqual({ ok: true, value: original });
  });
});

describe('APPLY_LOCATOR_TO_GROUPS', () => {
  it('applies the locator to every account in the group, without needing to unlock', async () => {
    store['senmurv:accounts'] = [
      makeAccount({ id: 'acct_1', group: 'Group A' }),
      makeAccount({ id: 'acct_2', group: 'Group A' }),
      makeAccount({ id: 'acct_3', group: 'Group B' }),
    ];

    const res = await send({
      type: MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS,
      payload: {
        groups: ['Group A'],
        seed: { field: 'username', kind: 'xpath', query: '//input[@id="u"]' },
      },
    });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts.find((a) => a.id === 'acct_1')?.usernameField).toEqual({
      kind: 'xpath',
      query: '//input[@id="u"]',
    });
    expect(accounts.find((a) => a.id === 'acct_2')?.usernameField).toEqual({
      kind: 'xpath',
      query: '//input[@id="u"]',
    });
    expect(accounts.find((a) => a.id === 'acct_3')?.usernameField).toEqual(
      makeAccount().usernameField
    );
    expect(store['senmurv:accounts']).toEqual(accounts);
  });

  it('applies to every account across several groups at once', async () => {
    store['senmurv:accounts'] = [
      makeAccount({ id: 'acct_1', group: 'Group A' }),
      makeAccount({ id: 'acct_2', group: 'Group B' }),
      makeAccount({ id: 'acct_3', group: 'Group C' }),
    ];

    const res = await send({
      type: MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS,
      payload: {
        groups: ['Group A', 'Group B'],
        seed: { field: 'username', kind: 'xpath', query: '//input[@id="u"]' },
      },
    });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts.find((a) => a.id === 'acct_1')?.usernameField).toEqual({
      kind: 'xpath',
      query: '//input[@id="u"]',
    });
    expect(accounts.find((a) => a.id === 'acct_2')?.usernameField).toEqual({
      kind: 'xpath',
      query: '//input[@id="u"]',
    });
    expect(accounts.find((a) => a.id === 'acct_3')?.usernameField).toEqual(
      makeAccount().usernameField
    );
  });

  it('applies to the password field and the login button field too', async () => {
    store['senmurv:accounts'] = [makeAccount({ id: 'acct_1', group: 'Group A' })];

    const passwordRes = await send({
      type: MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS,
      payload: { groups: ['Group A'], seed: { field: 'password', kind: 'css', query: '#pw' } },
    });
    const passwordAccounts = (passwordRes as Response).value as Account[];
    expect(passwordAccounts[0]?.passwordField).toEqual({ kind: 'css', query: '#pw' });

    const buttonRes = await send({
      type: MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS,
      payload: { groups: ['Group A'], seed: { field: 'loginButton', kind: 'css', query: '#go' } },
    });
    const buttonAccounts = (buttonRes as Response).value as Account[];
    expect(buttonAccounts[0]?.loginButton).toEqual({ kind: 'css', query: '#go' });
  });

  it('is a no-op for an empty list, or one with only Default in it', async () => {
    const original = [makeAccount({ id: 'acct_1' })]; // ungrouped -> Default
    store['senmurv:accounts'] = original;

    const emptyRes = await send({
      type: MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS,
      payload: { groups: [], seed: { field: 'username', kind: 'css', query: '#u' } },
    });
    expect(emptyRes).toEqual({ ok: true, value: original });

    const defaultRes = await send({
      type: MESSAGE_TYPES.APPLY_LOCATOR_TO_GROUPS,
      payload: {
        groups: ['Default'],
        seed: { field: 'username', kind: 'css', query: '#u' },
      },
    });
    expect(defaultRes).toEqual({ ok: true, value: original });
  });
});

describe('GET_DEFAULT_PASSWORD_STATE / SAVE_DEFAULT_PASSWORD / CLEAR_DEFAULT_PASSWORD', () => {
  it('reports not set initially', async () => {
    const res = await send({ type: MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE });
    expect(res).toEqual({ ok: true, value: { isSet: false, updatedAt: null } });
  });

  it('sets, reports, and clears the default password', async () => {
    await send({
      type: MESSAGE_TYPES.SET_ACCOUNTS_PIN,
      payload: { pin: '123456', sessionMinutes: 30 },
    });
    const saveRes = await send({
      type: MESSAGE_TYPES.SAVE_DEFAULT_PASSWORD,
      payload: { password: 'defaultpw' },
    });
    expect(saveRes).toEqual({ ok: true, value: undefined });
    expect(JSON.stringify(store)).not.toContain('defaultpw');

    const state = await send({ type: MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE });
    expect(state).toMatchObject({ ok: true, value: { isSet: true } });

    const clearRes = await send({ type: MESSAGE_TYPES.CLEAR_DEFAULT_PASSWORD });
    expect(clearRes).toEqual({ ok: true, value: undefined });
    const stateAfter = await send({ type: MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE });
    expect(stateAfter).toEqual({ ok: true, value: { isSet: false, updatedAt: null } });
  });
});

describe('CHANGE_ACCOUNTS_PIN', () => {
  it('re-encrypts every account password and the default password under the new PIN', async () => {
    await setUpPin('111111', 30);
    const passwordA = await encryptSecret('secret-a');
    store['senmurv:accounts'] = [makeAccount({ id: 'acct_1', encryptedPassword: passwordA })];
    const passwordDefault = await encryptSecret('default-secret');
    store['senmurv:defaultPassword'] = { encryptedPassword: passwordDefault, updatedAt: 1 };

    const res = await send({
      type: MESSAGE_TYPES.CHANGE_ACCOUNTS_PIN,
      payload: { currentPin: '111111', newPin: '222222' },
    });
    expect(res).toEqual({ ok: true, value: undefined });

    // Old PIN no longer works.
    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });
    const oldPinResult = await send({
      type: MESSAGE_TYPES.UNLOCK_ACCOUNTS,
      payload: { pin: '111111' },
    });
    expect(oldPinResult).toMatchObject({ ok: false, error: 'Incorrect PIN.' });

    // New PIN unlocks and decrypts the saved account's password correctly.
    const newPinResult = await send({
      type: MESSAGE_TYPES.UNLOCK_ACCOUNTS,
      payload: { pin: '222222' },
    });
    expect(newPinResult).toEqual({ ok: true, value: undefined });

    const accounts = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS });
    const reencrypted = ((accounts as Response).value as Account[])[0]?.encryptedPassword;
    expect(reencrypted?.ciphertext).not.toBe(passwordA.ciphertext);
  });

  it('rejects an incorrect current PIN without changing anything', async () => {
    await setUpPin('111111', 30);
    const res = await send({
      type: MESSAGE_TYPES.CHANGE_ACCOUNTS_PIN,
      payload: { currentPin: '000000', newPin: '222222' },
    });
    expect(res).toMatchObject({ ok: false, error: 'Incorrect PIN.' });
  });

  it('rejects a new PIN outside the 6-15 digit range, even with the correct current PIN', async () => {
    await setUpPin('111111', 30);
    const tooShort = await send({
      type: MESSAGE_TYPES.CHANGE_ACCOUNTS_PIN,
      payload: { currentPin: '111111', newPin: '12345' },
    });
    expect(tooShort).toMatchObject({ ok: false, error: 'PIN must be 6-15 digits.' });

    const tooLong = await send({
      type: MESSAGE_TYPES.CHANGE_ACCOUNTS_PIN,
      payload: { currentPin: '111111', newPin: '1234567890123456' },
    });
    expect(tooLong).toMatchObject({ ok: false, error: 'PIN must be 6-15 digits.' });

    // The original PIN still works -- neither rejected attempt changed anything.
    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });
    const stillWorks = await send({
      type: MESSAGE_TYPES.UNLOCK_ACCOUNTS,
      payload: { pin: '111111' },
    });
    expect(stillWorks).toEqual({ ok: true, value: undefined });
  });
});

describe('RUN_ACCOUNT_LOGIN', () => {
  it('navigates, waits for load, and asks the content script to fill + click', async () => {
    await setUpPin('123456', 30);
    const encryptedPassword = await encryptSecret('hunter2');
    store['senmurv:accounts'] = [makeAccount({ encryptedPassword })];
    chromeMock.tabs.sendMessage.mockResolvedValueOnce({ ok: true, value: undefined });

    const resultPromise = send({
      type: MESSAGE_TYPES.RUN_ACCOUNT_LOGIN,
      payload: { id: 'acct_1' },
    });
    await completeNavigation();
    const res = await resultPromise;

    expect(res).toEqual({ ok: true, value: undefined });
    expect(chromeMock.tabs.update).toHaveBeenCalledWith(1, { url: 'https://sub.x.com' });
    const [, sentMessage] = chromeMock.tabs.sendMessage.mock.calls[0] as unknown as [
      number,
      { type: string; payload: { username: string; password: string } },
    ];
    expect(sentMessage.type).toBe(MESSAGE_TYPES.ACCOUNT_LOGIN_FILL);
    expect(sentMessage.payload.username).toBe('sss@ss.com');
    expect(sentMessage.payload.password).toBe('hunter2');
  });

  it('refuses to navigate to a blocked address', async () => {
    await setUpPin('123456', 30);
    const encryptedPassword = await encryptSecret('hunter2');
    store['senmurv:accounts'] = [
      makeAccount({ address: 'chrome://extensions', encryptedPassword }),
    ];

    const res = await send({ type: MESSAGE_TYPES.RUN_ACCOUNT_LOGIN, payload: { id: 'acct_1' } });
    expect(res).toMatchObject({
      ok: false,
      error: 'This address is not allowed (chrome://, Web Store, or similar).',
      code: 'errors:accounts.addressNotAllowed',
    });
    expect(chromeMock.tabs.update).not.toHaveBeenCalled();
  });

  it('reports a locked error instead of hanging when Accounts are locked', async () => {
    store['senmurv:accounts'] = [makeAccount({ useDefaultPassword: false })];
    const res = await send({ type: MESSAGE_TYPES.RUN_ACCOUNT_LOGIN, payload: { id: 'acct_1' } });
    expect(res).toMatchObject({ ok: false });
  });

  it('uses the shared default password when the account has none of its own', async () => {
    await setUpPin('123456', 30);
    const encryptedPassword = await encryptSecret('shared-default');
    store['senmurv:defaultPassword'] = { encryptedPassword, updatedAt: 1 };
    store['senmurv:accounts'] = [makeAccount({ useDefaultPassword: true })];
    chromeMock.tabs.sendMessage.mockResolvedValueOnce({ ok: true, value: undefined });

    const resultPromise = send({
      type: MESSAGE_TYPES.RUN_ACCOUNT_LOGIN,
      payload: { id: 'acct_1' },
    });
    await completeNavigation();
    await resultPromise;

    const [, sentMessage] = chromeMock.tabs.sendMessage.mock.calls[0] as unknown as [
      number,
      { payload: { password: string } },
    ];
    expect(sentMessage.payload.password).toBe('shared-default');
  });
});

interface AccountsExportValue {
  accounts: { name: string; password?: string; useDefaultPassword: boolean }[];
  defaultPassword?: string;
}

describe('EXPORT_ACCOUNTS', () => {
  it('decrypts accounts and the default password when the PIN is correct', async () => {
    await setUpPin('123456', 30);
    store['senmurv:accounts'] = [
      makeAccount({ id: 'acct_1', encryptedPassword: await encryptSecret('hunter2') }),
    ];
    store['senmurv:defaultPassword'] = {
      encryptedPassword: await encryptSecret('defaultPw'),
      updatedAt: 1,
    };

    const res = await send({ type: MESSAGE_TYPES.EXPORT_ACCOUNTS, payload: { pin: '123456' } });
    expect(res).toMatchObject({ ok: true });
    const value = (res as Response).value as AccountsExportValue;
    expect(value.accounts).toHaveLength(1);
    expect(value.accounts[0]).toMatchObject({ name: 'My Site', password: 'hunter2' });
    expect(value.defaultPassword).toBe('defaultPw');
  });

  it('rejects an incorrect PIN and reveals nothing', async () => {
    await setUpPin('123456', 30);
    store['senmurv:accounts'] = [
      makeAccount({ encryptedPassword: await encryptSecret('hunter2') }),
    ];
    const res = await send({ type: MESSAGE_TYPES.EXPORT_ACCOUNTS, payload: { pin: '000000' } });
    expect(res).toMatchObject({ ok: false, error: 'Incorrect PIN.' });
  });

  it('only exports the accounts whose ids are given', async () => {
    await setUpPin('123456', 30);
    store['senmurv:accounts'] = [
      makeAccount({ id: 'acct_1', name: 'A', encryptedPassword: await encryptSecret('pw-a') }),
      makeAccount({ id: 'acct_2', name: 'B', encryptedPassword: await encryptSecret('pw-b') }),
    ];
    const res = await send({
      type: MESSAGE_TYPES.EXPORT_ACCOUNTS,
      payload: { pin: '123456', ids: ['acct_2'] },
    });
    expect(res).toMatchObject({ ok: true });
    const value = (res as Response).value as AccountsExportValue;
    expect(value.accounts).toHaveLength(1);
    expect(value.accounts[0]).toMatchObject({ name: 'B', password: 'pw-b' });
  });

  it('works even while Accounts is currently locked, and leaves it locked afterward', async () => {
    await setUpPin('123456', 30);
    store['senmurv:accounts'] = [
      makeAccount({ encryptedPassword: await encryptSecret('hunter2') }),
    ];
    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });

    const res = await send({ type: MESSAGE_TYPES.EXPORT_ACCOUNTS, payload: { pin: '123456' } });
    expect(res).toMatchObject({ ok: true });

    const state = await send({ type: MESSAGE_TYPES.GET_ACCOUNTS_LOCK_STATE });
    expect((state as Response).value).toMatchObject({ isUnlocked: false });
  });

  it('an account using the default password has no password field of its own', async () => {
    await setUpPin('123456', 30);
    store['senmurv:accounts'] = [makeAccount({ useDefaultPassword: true })];
    const res = await send({ type: MESSAGE_TYPES.EXPORT_ACCOUNTS, payload: { pin: '123456' } });
    const value = (res as Response).value as AccountsExportValue;
    expect(value.accounts[0]?.password).toBeUndefined();
    expect(value.accounts[0]?.useDefaultPassword).toBe(true);
  });
});

function importDraft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'My Site',
    address: 'https://sub.x.com',
    username: 'sss@ss.com',
    useDefaultPassword: false,
    password: 'hunter2',
    usernameField: { kind: 'css', query: '#username' },
    passwordField: { kind: 'css', query: '#password' },
    loginButton: { kind: 'css', query: '#login' },
    ...overrides,
  };
}

describe('IMPORT_ACCOUNTS', () => {
  it('encrypts and adds imported accounts with fresh ids and de-duplicated names', async () => {
    await setUpPin('123456', 30);
    store['senmurv:accounts'] = [makeAccount({ id: 'acct_1', name: 'My Site' })];

    const res = await send({
      type: MESSAGE_TYPES.IMPORT_ACCOUNTS,
      payload: { accounts: [importDraft()] },
    });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts).toHaveLength(2);
    const imported = accounts.find((a) => a.id !== 'acct_1');
    expect(imported?.name).toBe('My Site (2)');
    expect(imported?.encryptedPassword?.ciphertext).toBeDefined();
    expect(JSON.stringify(store)).not.toContain('hunter2');
  });

  it('imports a useDefaultPassword account with no password of its own', async () => {
    await setUpPin('123456', 30);
    const res = await send({
      type: MESSAGE_TYPES.IMPORT_ACCOUNTS,
      payload: {
        accounts: [importDraft({ useDefaultPassword: true, password: undefined })],
      },
    });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts[0]?.encryptedPassword).toBeUndefined();
    expect(accounts[0]?.useDefaultPassword).toBe(true);
  });

  it('fails clearly when Accounts is locked', async () => {
    await setUpPin('123456', 30);
    await send({ type: MESSAGE_TYPES.LOCK_ACCOUNTS });
    const res = await send({
      type: MESSAGE_TYPES.IMPORT_ACCOUNTS,
      payload: { accounts: [importDraft()] },
    });
    // Thrown inside crypto.ts, mapped back to its code by the worker's failFrom.
    expect(res).toMatchObject({
      ok: false,
      error: 'Accounts are locked. Enter your PIN to continue.',
      code: 'errors:crypto.locked',
    });
  });

  it('sets the default password only when defaultPassword is provided', async () => {
    await setUpPin('123456', 30);
    const res = await send({
      type: MESSAGE_TYPES.IMPORT_ACCOUNTS,
      payload: {
        accounts: [importDraft({ useDefaultPassword: true, password: undefined })],
        defaultPassword: 'sharedPw',
      },
    });
    expect(res).toMatchObject({ ok: true });
    const stateRes = await send({ type: MESSAGE_TYPES.GET_DEFAULT_PASSWORD_STATE });
    expect((stateRes as Response).value).toMatchObject({ isSet: true });
  });

  it('carries group and description through to the saved account', async () => {
    await setUpPin('123456', 30);
    const res = await send({
      type: MESSAGE_TYPES.IMPORT_ACCOUNTS,
      payload: {
        accounts: [importDraft({ group: 'Group A', description: 'Staging login' })],
      },
    });
    expect(res).toMatchObject({ ok: true });
    const accounts = (res as Response).value as Account[];
    expect(accounts[0]?.group).toBe('Group A');
    expect(accounts[0]?.description).toBe('Staging login');
  });
});
