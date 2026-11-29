import { describe, expect, it, vi } from 'vitest';
import { cancelPendingReview, submittedState } from '../../scripts/cws-cancel-pending.mjs';

const ENV = {
  EXTENSION_ID: 'ext123',
  PUBLISHER_ID: 'pub456',
  CLIENT_ID: 'client',
  CLIENT_SECRET: 'secret',
  REFRESH_TOKEN: 'refresh',
};
const ITEM = 'https://chromewebstore.googleapis.com/v2/publishers/pub456/items/ext123';

/** The slice of a fetch Response the script reads: ok, status and text(). */
function json(body, status = 200) {
  const text = body === undefined ? '' : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text };
}

/**
 * A fake Chrome Web Store. `states` is the sequence of submitted states that
 * successive fetchStatus calls return (the last one repeats).
 */
function fakeStore({ states, cancelStatus = 200, tokenStatus = 200 }) {
  const calls = [];
  let statusCalls = 0;
  const fetchImpl = vi.fn(async (url, init = {}) => {
    calls.push({ url, method: init.method, auth: init.headers?.Authorization });
    if (url.includes('oauth2')) {
      return tokenStatus === 200
        ? json({ access_token: 'tok' })
        : json({ error: 'invalid_grant', error_description: 'Bad Request' }, tokenStatus);
    }
    if (url === `${ITEM}:fetchStatus`) {
      const state = states[Math.min(statusCalls++, states.length - 1)];
      return json(state ? { submittedItemRevisionStatus: { state } } : {});
    }
    if (url === `${ITEM}:cancelSubmission`) {
      return cancelStatus === 200
        ? json(undefined)
        : json({ error: { code: cancelStatus, message: 'Nope' } }, cancelStatus);
    }
    throw new Error(`unexpected request ${url}`);
  });
  return { fetchImpl, calls };
}

const quiet = { log: () => undefined, sleep: () => Promise.resolve() };

describe('submittedState', () => {
  it('reads the submitted revision state, or undefined', () => {
    expect(submittedState({ submittedItemRevisionStatus: { state: 'PENDING_REVIEW' } })).toBe(
      'PENDING_REVIEW'
    );
    expect(submittedState({})).toBeUndefined();
    expect(submittedState(undefined)).toBeUndefined();
  });
});

describe('cancelPendingReview', () => {
  it('does nothing when no submission is in review', async () => {
    const store = fakeStore({ states: [undefined] });
    await expect(
      cancelPendingReview({ env: ENV, fetchImpl: store.fetchImpl, ...quiet })
    ).resolves.toBe('none');
    expect(store.calls.some((c) => c.url.endsWith(':cancelSubmission'))).toBe(false);
  });

  it.each(['PUBLISHED', 'STAGED', 'REJECTED', 'CANCELLED'])(
    'leaves a %s item alone',
    async (state) => {
      const store = fakeStore({ states: [state] });
      await expect(
        cancelPendingReview({ env: ENV, fetchImpl: store.fetchImpl, ...quiet })
      ).resolves.toBe('none');
      expect(store.calls.some((c) => c.url.endsWith(':cancelSubmission'))).toBe(false);
    }
  );

  it('cancels a pending review and waits until the store confirms', async () => {
    const store = fakeStore({ states: ['PENDING_REVIEW', 'PENDING_REVIEW', 'CANCELLED'] });
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(
      cancelPendingReview({ env: ENV, fetchImpl: store.fetchImpl, log: () => undefined, sleep })
    ).resolves.toBe('cancelled');

    const cancel = store.calls.find((c) => c.url.endsWith(':cancelSubmission'));
    expect(cancel).toMatchObject({ method: 'POST', auth: 'Bearer tok' });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('fails if the store still reports the review after polling', async () => {
    const store = fakeStore({ states: ['PENDING_REVIEW'] });
    await expect(
      cancelPendingReview({ env: ENV, fetchImpl: store.fetchImpl, ...quiet, maxPolls: 3 })
    ).rejects.toThrow('still reports it as in review');
  });

  it('reports a failed cancel with the API message', async () => {
    const store = fakeStore({ states: ['PENDING_REVIEW'], cancelStatus: 403 });
    await expect(
      cancelPendingReview({ env: ENV, fetchImpl: store.fetchImpl, ...quiet })
    ).rejects.toThrow('Cancelling the submission failed (HTTP 403): Nope');
  });

  it('reports bad credentials', async () => {
    const store = fakeStore({ states: [undefined], tokenStatus: 400 });
    await expect(
      cancelPendingReview({ env: ENV, fetchImpl: store.fetchImpl, ...quiet })
    ).rejects.toThrow('Fetching an access token failed (HTTP 400): Bad Request');
  });

  it('requires every credential and names the missing ones', async () => {
    const { fetchImpl } = fakeStore({ states: [undefined] });
    await expect(
      cancelPendingReview({
        env: { ...ENV, PUBLISHER_ID: '', REFRESH_TOKEN: undefined },
        fetchImpl,
        ...quiet,
      })
    ).rejects.toThrow('Missing environment variables: PUBLISHER_ID, REFRESH_TOKEN');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('never logs the credentials', async () => {
    const lines = [];
    const store = fakeStore({ states: ['PENDING_REVIEW', 'CANCELLED'] });
    await cancelPendingReview({
      env: ENV,
      fetchImpl: store.fetchImpl,
      log: (m) => lines.push(m),
      sleep: () => Promise.resolve(),
    });
    const output = lines.join('\n');
    for (const secret of ['secret', 'refresh', 'tok']) expect(output).not.toContain(secret);
  });
});
