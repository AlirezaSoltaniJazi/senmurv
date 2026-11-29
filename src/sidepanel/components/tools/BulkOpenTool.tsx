import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { browser } from '@/shared/browser-api';
import { hasUrl, parseBulkUrls } from '@/shared/tools/bulk-open';
import { useT } from '@/sidepanel/i18n';

const SAMPLE = 'https://example.com\napp.example.com/login\nhttps://example.org/docs';

const PLACEHOLDER = 'https://example.com\napp.example.com/login\n…';

/** Above this many valid URLs, confirm before opening — an accidental paste
 *  (or a stray extra line) shouldn't silently spawn dozens of tabs. */
const CONFIRM_THRESHOLD = 10;

export function BulkOpenTool(): ReactElement {
  const t = useT('tool-bulkopen');
  const tc = useT('common');
  const [input, setInput] = useState('');
  const [opening, setOpening] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // Memoized on [input] — re-normalizing/validating every pasted line
  // shouldn't happen on every render (e.g. the `opening`/`status` state
  // changes during openAll()), only when the text actually changes.
  const parsed = useMemo(() => parseBulkUrls(input), [input]);
  const valid = useMemo(() => parsed.filter(hasUrl), [parsed]);
  const invalid = useMemo(() => parsed.filter((p) => p.url === null), [parsed]);

  async function openAll(): Promise<void> {
    if (valid.length === 0) return;
    if (
      valid.length > CONFIRM_THRESHOLD &&
      !window.confirm(t('confirmOpen', { count: valid.length }))
    ) {
      return;
    }
    setStatus(null);
    setOpening(true);
    let opened = 0;
    const failed: string[] = [];
    for (const entry of valid) {
      try {
        await browser.tabs.create({ url: entry.url, active: false });
        opened += 1;
      } catch {
        failed.push(entry.raw);
      }
    }
    setOpening(false);
    setStatus(
      failed.length === 0
        ? t('opened', { count: opened })
        : t('openedWithFailures', {
            count: opened,
            failed: failed.length,
            urls: failed.join(', '),
          })
    );
  }

  return (
    <>
      <textarea
        className="name-input"
        style={{ width: '100%', minHeight: '140px', resize: 'vertical' }}
        placeholder={PLACEHOLDER}
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setStatus(null);
        }}
        spellCheck={false}
        dir="ltr"
      />
      {invalid.length > 0 && (
        <p className="hint">
          {t('invalidLines', {
            count: invalid.length,
            lines: invalid.map((i) => i.raw).join(', '),
          })}
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={opening || valid.length === 0}
          onClick={() => void openAll()}
        >
          {opening ? t('opening') : t('open', { count: valid.length })}
        </button>
        <button type="button" onClick={() => setInput(SAMPLE)}>
          {t('sample')}
        </button>
        <button
          type="button"
          onClick={() => {
            setInput('');
            setStatus(null);
          }}
        >
          {tc('clear')}
        </button>
      </div>
      {status && <p className="status">{status}</p>}
    </>
  );
}
