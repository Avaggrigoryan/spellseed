import { upperCase, type CleanSettings, type LanguageSettings } from '@spellseed/core';

type Replacement = CleanSettings['replacements'][number];

/** The same for the capital, or undefined where there is none. */
function inCapitals({ from, to }: Replacement, { casing }: LanguageSettings): Replacement | undefined {
  const capital = { from: upperCase(from, casing), to: upperCase(to, casing) };
  return capital.from !== from && capital.to !== to ? capital : undefined;
}

/** "Read this letter as that one", for the small letter and its capital. A newer wish takes the place of an older one. */
export function withReplacement(replacements: readonly Replacement[], from: string, to: string, language: LanguageSettings): Replacement[] {
  const wish = { from, to };
  const capital = inCapitals(wish, language);
  const wishes = capital ? [wish, capital] : [wish];
  return [...replacements.filter((old) => !wishes.some((other) => other.from === old.from)), ...wishes];
}

/** What a list has to show: a capital that only follows its small letter is not a second wish. */
export function withoutCapitals(replacements: readonly Replacement[], language: LanguageSettings): Replacement[] {
  const follows = ({ from, to }: Replacement) =>
    replacements.some((other) => {
      const capital = inCapitals(other, language);
      return capital?.from === from && capital.to === to;
    });
  return replacements.filter((entry) => !follows(entry));
}

/** Takes one back, together with the capital that follows it. */
export function withoutReplacement(replacements: readonly Replacement[], entry: Replacement, language: LanguageSettings): Replacement[] {
  const capital = inCapitals(entry, language);
  return replacements.filter((other) => ![entry, capital].some((gone) => other.from === gone?.from && other.to === gone.to));
}

export type Role = 'ends' | 'inside' | 'edge';

/** What a sign is to the words now: it ends them, stands inside them, or also at their edges. */
export function roleOf(char: string, { wordChars, edgeChars }: LanguageSettings): Role {
  if (edgeChars.includes(char)) return 'edge';
  return wordChars.includes(char) ? 'inside' : 'ends';
}

export function withRole(char: string, role: Role, { wordChars, edgeChars }: LanguageSettings): Pick<LanguageSettings, 'wordChars' | 'edgeChars'> {
  const without = (chars: string) => [...chars].filter((other) => other !== char).join('');
  return {
    wordChars: role === 'ends' ? without(wordChars) : without(wordChars) + char,
    edgeChars: role === 'edge' ? without(edgeChars) + char : without(edgeChars),
  };
}

/**
 * Settings for one apostrophe in all words, or null to leave them as they were typed. The lists of signs that belong to
 * words have to name the same one: a sign on those lists is never turned into another.
 */
export function withApostrophe(
  apostrophe: string | null,
  typed: readonly string[],
  all: readonly string[],
  { wordChars, edgeChars }: LanguageSettings,
): Pick<LanguageSettings, 'apostrophe' | 'wordChars' | 'edgeChars'> {
  const has = (chars: string) => all.some((char) => chars.includes(char));
  const without = (chars: string) => [...chars].filter((char) => !all.includes(char)).join('');
  const own = apostrophe === null ? typed.join('') : apostrophe;
  return {
    apostrophe,
    wordChars: has(wordChars) ? without(wordChars) + own : wordChars,
    edgeChars: has(edgeChars) ? without(edgeChars) + own : edgeChars,
  };
}

/** Puts a mark on the list of those that are no part of the spelling, or takes it off. */
export function withIgnored(char: string, ignored: boolean, { ignoreChars }: LanguageSettings): Pick<LanguageSettings, 'ignoreChars'> {
  const others = [...ignoreChars].filter((other) => other !== char).join('');
  return { ignoreChars: ignored ? others + char : others };
}
