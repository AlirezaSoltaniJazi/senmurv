import { useState } from 'react';
import type { ReactElement } from 'react';
import {
  decodeText,
  ENCODE_DECODE_ERRORS,
  encodeText,
  ENCODING_OPTIONS,
} from '@/shared/tools/encode-decode';
import type { EncodeDecodeErrorCode, EncodingKind } from '@/shared/tools/encode-decode';
import type { Result } from '@/shared/types';
import { CopyButton } from '@/sidepanel/components/CopyButton';
import { useT } from '@/sidepanel/i18n';

const SAMPLE = 'Hello, World! <café & friends>';

/** The stable code of one of the module's English errors, or null for anything else. */
function errorCode(message: string): EncodeDecodeErrorCode | null {
  const codes = Object.keys(ENCODE_DECODE_ERRORS) as EncodeDecodeErrorCode[];
  return codes.find((code) => ENCODE_DECODE_ERRORS[code] === message) ?? null;
}

export function EncodeDecodeTool(): ReactElement {
  const t = useT('tool-encode');
  const tc = useT('common');
  const [input, setInput] = useState('');
  const [format, setFormat] = useState<EncodingKind>('base64');
  const [error, setError] = useState<string | null>(null);

  const apply = (next: Result<string>): void => {
    if (next.ok) {
      setInput(next.value);
      setError(null);
    } else {
      setError(next.error);
    }
  };

  // The module's own errors translate by code; anything else is shown as-is.
  const code = error !== null ? errorCode(error) : null;

  return (
    <>
      <p className="hint">{t('intro')}</p>
      <textarea
        className="name-input"
        style={{ width: '100%', minHeight: '90px', resize: 'vertical' }}
        placeholder={t('placeholder')}
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setError(null);
        }}
        spellCheck={false}
      />
      <div className="chips">
        {ENCODING_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className={format === opt.key ? 'chip active' : 'chip'}
            onClick={() => {
              setFormat(opt.key);
              setError(null);
            }}
          >
            {opt.key === 'html' ? t('format.html') : opt.label}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" className="primary" onClick={() => apply(encodeText(input, format))}>
          {t('encode')}
        </button>
        <button type="button" onClick={() => apply(decodeText(input, format))}>
          {t('decode')}
        </button>
        <button type="button" onClick={() => setInput(SAMPLE)}>
          {t('sample')}
        </button>
        <button
          type="button"
          onClick={() => {
            setInput('');
            setError(null);
          }}
        >
          {tc('clear')}
        </button>
        <CopyButton text={input} className="copy-btn-lg" />
      </div>
      {error !== null && <p className="error">{code !== null ? t.dyn(`error.${code}`) : error}</p>}
    </>
  );
}
