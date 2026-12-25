import { normalizeText, tokenize, type CleanSettings, type LanguageSettings, type Project, type Token } from '@spellseed/core';
import type { ProjectChange } from '../state/change.ts';

/**
 * Each of these as the settings would write it, or null where they do not take it as exactly one word. All at once,
 * because preparing a text is costly and a hundred thousand of them would be slow.
 */
export function respell(words: readonly string[], language: LanguageSettings, clean: CleanSettings): { as: string; word: string | null }[] {
  if (words.length === 0) return [];
  // An empty line between them: a hyphen at the end of a line would otherwise tie two words together.
  const text = normalizeText(words.join('\n\n'), language, { ...clean, dedupeLines: false, excludedLines: [] });
  const tokens = tokenize(text, language, clean);
  let token = tokens.next();
  let start = 0;
  return text.split('\n\n').map((line) => {
    const end = start + line.length;
    const found: Token[] = [];
    for (; !token.done && token.value.start < end; token = tokens.next()) found.push(token.value);
    const [only] = found;
    const isWhole = found.length === 1 && only!.start === start && only!.end === end;
    start = end + 2;
    return { as: line, word: isWhole ? only!.word : null };
  });
}

/** Answers belong to spellings. When other settings spell the words differently, their answers have to go with them. */
export function movedDecisions({ decisions }: Project, { language, clean }: Project): NonNullable<ProjectChange['decisions']> {
  const old = [...decisions.values()];
  const words = respell(old.map(({ word }) => word), language, clean);
  const fixes = respell(old.map(({ fix }) => fix ?? 'x'), language, clean);
  return old.flatMap((decision, index): NonNullable<ProjectChange['decisions']> => {
    const word = words[index]!.word ?? decision.word;
    const fix = decision.fix === undefined ? undefined : (fixes[index]!.word ?? decision.fix);
    if (word === decision.word && fix === decision.fix) return [];
    const next = { ...decision, word, ...(fix !== undefined && { fix }) };
    // "teh" that should have been "the" is no longer a mistake when it is now read as "the".
    if (next.fix === next.word) delete next.fix;
    if (word === decision.word) return [[word, next]];
    // An answer that was given to the new spelling itself is worth more.
    return decisions.has(word) ? [[decision.word, null]] : [[decision.word, null], [word, next]];
  });
}

/** How many taught endings hold words that other settings would spell differently. Nobody can move those but the one who taught them. */
export function outdatedPatterns({ patterns }: Project, { language, clean }: Project): number {
  return patterns.filter(({ example, members }) => {
    const words = [example.base, ...example.forms, ...members.map(({ word }) => word)];
    return respell(words, language, clean).some(({ word }, index) => word !== null && word !== words[index]);
  }).length;
}
