#!/usr/bin/env node
// Cancels a Chrome Web Store submission that is still in review, so the release
// workflow can upload a newer version. The store allows one submission in review
// at a time and rejects uploads meanwhile ("You may not edit or publish an item
// that is in review"), which happens whenever two releases land within one
// review window. The new version contains everything the cancelled one had.
//
// Only a submission in PENDING_REVIEW is touched; the live version is not.
// Reads the same env vars as chrome-webstore-upload-cli v4: EXTENSION_ID,
// PUBLISHER_ID, CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN. Never logs them.
//
// API: https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items

import { pathToFileURL } from 'node:url';

const API_ROOT = 'https://chromewebstore.googleapis.com/v2';
const TOKEN_URI = 'https://www.googleapis.com/oauth2/v4/token';
const REQUIRED_ENV = [
  'EXTENSION_ID',
  'PUBLISHER_ID',
  'CLIENT_ID',
  'CLIENT_SECRET',
  'REFRESH_TOKEN',
];

async function readJson(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function errorMessage(body) {
  if (typeof body.error === 'string') return body.error_description ?? body.error;
  if (body.error && typeof body.error === 'object' && body.error.message) return body.error.message;
  return 'Unknown error';
}

async function request(fetchImpl, url, init, what) {
  const response = await fetchImpl(url, init);
  const body = await readJson(response);
  if (!response.ok) {
    throw new Error(`${what} failed (HTTP ${response.status}): ${errorMessage(body)}`);
  }
  return body;
}

/** The state of the submission awaiting review, or undefined if there is none. */
export function submittedState(status) {
  return status?.submittedItemRevisionStatus?.state;
}

/**
 * Cancel the item's in-review submission, if any, and wait until the store no
 * longer reports it as in review.
 *
 * @returns {Promise<'none' | 'cancelled'>} What was done.
 */
export async function cancelPendingReview({
  env = process.env,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = console.log,
  pollIntervalMs = 5000,
  maxPolls = 24,
} = {}) {
  const missing = REQUIRED_ENV.filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(', ')}`);

  const { access_token: token } = await request(
    fetchImpl,
    TOKEN_URI,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: env.CLIENT_ID,
        client_secret: env.CLIENT_SECRET,
        refresh_token: env.REFRESH_TOKEN,
        grant_type: 'refresh_token',
      }),
    },
    'Fetching an access token'
  );

  const item = `${API_ROOT}/publishers/${encodeURIComponent(env.PUBLISHER_ID)}/items/${encodeURIComponent(env.EXTENSION_ID)}`;
  const auth = { Authorization: `Bearer ${token}` };
  const fetchStatus = () =>
    request(
      fetchImpl,
      `${item}:fetchStatus`,
      { method: 'GET', headers: auth },
      'Fetching the item status'
    );

  if (submittedState(await fetchStatus()) !== 'PENDING_REVIEW') {
    log('No submission is in review; nothing to cancel.');
    return 'none';
  }

  log('An earlier submission is still in review; cancelling it so this version can be uploaded.');
  await request(
    fetchImpl,
    `${item}:cancelSubmission`,
    { method: 'POST', headers: auth },
    'Cancelling the submission'
  );

  for (let poll = 0; poll < maxPolls; poll++) {
    if (submittedState(await fetchStatus()) !== 'PENDING_REVIEW') {
      log('Cancelled the earlier submission.');
      return 'cancelled';
    }
    await sleep(pollIntervalMs);
  }
  throw new Error(
    'Cancelled the earlier submission, but the store still reports it as in review. ' +
      'Check the Developer Dashboard, then re-run the publish step.'
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Never block a release: on any problem, warn and let the upload run. If an
  // earlier submission really is still in review, the upload reports it.
  cancelPendingReview().catch((err) => {
    console.log(
      `::warning title=Chrome Web Store::Could not cancel an in-review submission: ${err.message}`
    );
  });
}
