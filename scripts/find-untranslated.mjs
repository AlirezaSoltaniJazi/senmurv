#!/usr/bin/env node
// Heuristic scan for user-visible English left hard-coded in side-panel TSX.
// Usage: node scripts/find-untranslated.mjs [file-or-dir ...]   (default: src/sidepanel)
// Exits 1 when anything is found. It is a lint aid, not a parser: review hits,
// and add `// i18n-ignore` at the end of a line that is deliberately literal
// (code samples, key names, brand).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['src/sidepanel'];

// The i18n framework itself (generic types read like tags) has no UI text.
const SKIP = new Set(['src/sidepanel/i18n.tsx']);

function walk(p) {
  if (statSync(p).isDirectory()) return readdirSync(p).flatMap((f) => walk(join(p, f)));
  return p.endsWith('.tsx') && !SKIP.has(p) ? [p] : [];
}

// Text that is fine untranslated: symbols, single keys, units, brand.
const ALLOWED =
  /^(?:[\s\d\W]*|[A-Z]|Ctrl|Cmd|Enter|Esc|Tab|Shift|Alt|K|JS|JSON|CSV|URL|UUID|OTP|PIN|ID|XPath|CSS|px|ms|Senmurv|WCAG|AA|AAA|A|IP|JWT|HTTP|HTTPS)$/;

const PATTERNS = [
  // JSX text between tags: >Some words<
  { re: />\s*([^<>{}\n]*[A-Za-z]{2,}[^<>{}\n]*?)\s*</g, group: 1 },
  // string-literal props users see
  {
    re: /\b(?:title|placeholder|aria-label|alt|label|hint|confirmLabel|emptyText)=(?:"([^"]*[A-Za-z]{2,}[^"]*)"|\{\s*'([^']*[A-Za-z]{2,}[^']*)'\s*\}|\{\s*`([^`]*[A-Za-z]{2,}[^`]*)`\s*\})/g,
  },
  // status / error / notice setters with literal text
  {
    re: /\bset(?:Status|Error|Message|Notice|Info|Warning|Result|Feedback)\(\s*(?:'([^']*[A-Za-z]{2,}[^']*)'|"([^"]*[A-Za-z]{2,}[^"]*)"|`([^`]*[A-Za-z]{2,}[^`]*)`)/g,
  },
  // window.confirm / alert
  { re: /\b(?:confirm|alert)\(\s*(?:'([^']+)'|"([^"]+)"|`([^`]+)`)/g },
];

let hits = 0;
for (const file of roots.flatMap(walk)) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.includes('i18n-ignore')) return;
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    for (const { re } of PATTERNS) {
      re.lastIndex = 0;
      for (const m of line.matchAll(re)) {
        const text = (m[1] ?? m[2] ?? m[3] ?? '').trim();
        if (!text || ALLOWED.test(text)) continue;
        // Skip TypeScript generics / comparisons that look like tags.
        if (/^[\w.]+\s*(?:[|&,]|=>|extends)/.test(text) || /^\s*[=&|?:]/.test(text)) continue;
        hits += 1;
        console.log(`${file}:${i + 1}: ${text.slice(0, 90)}`);
      }
    }
  });
}
console.log(`\n${hits} possible hard-coded string(s).`);
process.exit(hits ? 1 : 0);
