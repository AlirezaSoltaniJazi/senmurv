/**
 * Pure message formatting — no React, no extension APIs, so happy-dom tests
 * drive it directly. Message shapes (see src/locales/README.md):
 *
 *   "Saved {name}."                         plain text with {placeholders}
 *   { "one": "{count} item",                plural forms, chosen by
 *     "other": "{count} items" }            Intl.PluralRules (CLDR categories)
 *   ["First bullet", "Second bullet"]       an ordered list (Guide bullets)
 */

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** Plural forms keyed by CLDR category. `other` is mandatory in every language. */
export type PluralMessage = Partial<Record<PluralCategory, string>> & { other: string };

export type Message = string | PluralMessage | readonly string[];

/** Values substituted for `{name}` placeholders. `count` also selects the plural form. */
export type MessageVars = Readonly<Record<string, string | number>>;

export function isPluralMessage(m: unknown): m is PluralMessage {
  return (
    typeof m === 'object' &&
    m !== null &&
    !Array.isArray(m) &&
    typeof (m as Record<string, unknown>).other === 'string'
  );
}

const pluralRulesCache = new Map<string, Intl.PluralRules>();

function pluralRules(language: string): Intl.PluralRules {
  let rules = pluralRulesCache.get(language);
  if (!rules) {
    rules = new Intl.PluralRules(language);
    pluralRulesCache.set(language, rules);
  }
  return rules;
}

/** Pick the plural form for `count` in `language`, falling back to `other`. */
export function selectPlural(language: string, forms: PluralMessage, count: number): string {
  // Explicit zero wins when a language provides it, even where CLDR maps 0 to
  // `other` (English) — "No items" reads better than "0 items".
  if (count === 0 && forms.zero !== undefined) return forms.zero;
  const category = pluralRules(language).select(count) as PluralCategory;
  return forms[category] ?? forms.other;
}

/** Replace `{name}` placeholders; an unknown placeholder is left visible, never dropped. */
export function interpolate(template: string, vars?: MessageVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const v = vars[name];
    return v === undefined ? whole : String(v);
  });
}

/** Resolve one message to display text (lists are joined with newlines). */
export function formatMessage(language: string, message: Message, vars?: MessageVars): string {
  if (typeof message === 'string') return interpolate(message, vars);
  if (Array.isArray(message)) return message.map((m) => interpolate(m, vars)).join('\n');
  const plural = message as PluralMessage;
  const count = typeof vars?.count === 'number' ? vars.count : Number(vars?.count ?? 0);
  return interpolate(selectPlural(language, plural, count), vars);
}

/** Every `{placeholder}` name a message uses (across all plural forms / list items). */
export function placeholdersOf(message: Message): string[] {
  const texts =
    typeof message === 'string'
      ? [message]
      : Array.isArray(message)
        ? [...message]
        : Object.values(message as PluralMessage).filter((v): v is string => typeof v === 'string');
  const names = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\{(\w+)\}/g)) if (m[1]) names.add(m[1]);
  return [...names].sort();
}

/**
 * Split a template into text and placeholder parts, for rich rendering
 * (e.g. a `<kbd>` element in the middle of a translated sentence).
 */
export function splitPlaceholders(template: string): { text?: string; name?: string }[] {
  const parts: { text?: string; name?: string }[] = [];
  let last = 0;
  for (const m of template.matchAll(/\{(\w+)\}/g)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: template.slice(last, at) });
    parts.push({ name: m[1] ?? '' });
    last = at + m[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}
