/**
 * Messages: `{name}` is a value, `<name>…</name>` wraps part of the sentence in an element.
 * A message with several plural forms is an object with the keys of Intl.PluralRules; `{count}` chooses.
 */

export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Message = string | PluralForms;

export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'value'; name: string }
  | { kind: 'element'; name: string; parts: Part[] };

const TOKEN = /\{(\w+)\}|<(\/?)(\w+)>/g;

function parse(message: string): Part[] {
  const root: Part[] = [];
  const open: { name: string; parts: Part[] }[] = [{ name: '', parts: root }];
  const here = () => open[open.length - 1]!.parts;
  let last = 0;
  for (const match of message.matchAll(TOKEN)) {
    if (match.index > last) here().push({ kind: 'text', text: message.slice(last, match.index) });
    last = match.index + match[0].length;
    const [, value, closing, tag] = match;
    if (value !== undefined) here().push({ kind: 'value', name: value });
    else if (closing) {
      if (open.length === 1 || open.pop()!.name !== tag) throw new Error(`Unexpected </${tag}> in: ${message}`);
    } else {
      const element: Part = { kind: 'element', name: tag!, parts: [] };
      here().push(element);
      open.push(element);
    }
  }
  if (open.length > 1) throw new Error(`Missing </${open.pop()!.name}> in: ${message}`);
  if (last < message.length) here().push({ kind: 'text', text: message.slice(last) });
  return root;
}

const parsed = new Map<string, Part[]>();

export function partsOf(message: string): Part[] {
  let parts = parsed.get(message);
  if (!parts) parsed.set(message, (parts = parse(message)));
  return parts;
}

/** The names a message uses, sorted: what a translation must have in common with the original. */
export function placeholdersOf(message: string): string[] {
  const names = new Set<string>();
  const walk = (parts: Part[]) => {
    for (const part of parts) {
      if (part.kind === 'value') names.add(`{${part.name}}`);
      if (part.kind === 'element') {
        names.add(`<${part.name}>`);
        walk(part.parts);
      }
    }
  };
  walk(partsOf(message));
  return [...names].sort();
}

const rules = new Map<string, Intl.PluralRules>();

export function pickForm(message: Message, count: unknown, locale: string): string {
  if (typeof message === 'string') return message;
  if (typeof count !== 'number') return message.other;
  let rule = rules.get(locale);
  if (!rule) rules.set(locale, (rule = new Intl.PluralRules(locale)));
  return message[rule.select(count)] ?? message.other;
}

// Strong right-to-left letters: Hebrew to Arabic Extended, their presentation forms, and the RTL planes (Adlam, …).
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]|[\ud802\ud803\ud83a\ud83b][\udc00-\udfff]/;
const LTR = /[A-Za-z\u00c0-\u058f\u0900-\u1fff\u2c00-\ud7ff\uf900-\ufb17]/;

/** Fences off a value written in the other direction, so that it cannot reorder the sentence around it. */
export function isolate(value: string, direction: 'ltr' | 'rtl'): string {
  return (direction === 'ltr' ? RTL : LTR).test(value) ? `\u2068${value}\u2069` : value;
}
