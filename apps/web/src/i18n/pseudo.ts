import type { Messages } from './index.ts';
import type { Message } from './format.ts';

/**
 * A made-up interface language: English with accents and a third longer, between ⟦ and ⟧.
 * Shows contributors which text is not translatable yet and where longer languages would not fit.
 */
const ACCENTED: Record<string, string> = {
  a: 'á', c: 'ç', d: 'ð', e: 'é', g: 'ğ', i: 'í', k: 'ķ', l: 'ļ', n: 'ñ', o: 'ó', r: 'ŕ', s: 'š', t: 'ţ', u: 'ú', w: 'ŵ', y: 'ý', z: 'ž',
  A: 'Á', C: 'Ç', E: 'É', I: 'Í', N: 'Ñ', O: 'Ó', S: 'Š', T: 'Ţ', U: 'Ú', Y: 'Ý',
};

function pseudoText(text: string): string {
  // Placeholders and element names stay as they are.
  const accented = text.replace(/(\{\w+\}|<\/?\w+>)|[A-Za-z]/g, (char, name) => name ?? ACCENTED[char] ?? char);
  const extra = Math.ceil(text.replace(/\{\w+\}|<\/?\w+>/g, '').length / 3);
  return `⟦${accented}${' ' + 'ľóñğ'.repeat(Math.ceil(extra / 4)).slice(0, extra)}⟧`;
}

function pseudoMessage(message: Message): Message {
  if (typeof message === 'string') return pseudoText(message);
  return Object.fromEntries(Object.entries(message).map(([form, text]) => [form, pseudoText(text)])) as Message;
}

export function pseudo(messages: Messages): Messages {
  return Object.fromEntries(
    Object.entries(messages).map(([place, texts]) => [
      place,
      Object.fromEntries(Object.entries(texts).map(([key, message]) => [key, pseudoMessage(message)])),
    ]),
  );
}
