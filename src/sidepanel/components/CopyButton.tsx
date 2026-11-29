import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useT } from '@/sidepanel/i18n';

interface Props {
  text: string;
  label?: string;
  /**
   * Extra class(es) on the button. `.copy-btn` is compact by default (for use
   * inline next to a value); pass `copy-btn-lg` to size it like a standard action
   * button when it sits in a row alongside them.
   */
  className?: string;
}

export function CopyButton({ text, label, className }: Props): ReactElement {
  const t = useT('common');
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelReset(): void {
    if (resetTimer.current !== null) {
      clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
  }

  useEffect(() => cancelReset, []);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      cancelReset();
      resetTimer.current = setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard can be unavailable without focus; ignore silently.
    }
  }

  return (
    <button
      type="button"
      className={className ? `copy-btn ${className}` : 'copy-btn'}
      onClick={() => void copy()}
    >
      {copied ? t('copied') : (label ?? t('copy'))}
    </button>
  );
}
