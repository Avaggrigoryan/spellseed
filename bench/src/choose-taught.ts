/**
 * Chooses the words that the endings experiment teaches, and writes bench/taught.json. It was run
 * once, before any measurement. Run it again only when a language is added or a treebank replaced:
 *
 *     node bench/src/choose-taught.ts
 *
 * Nobody picks words by hand, and neither the test part nor the judge has a say. The rule stands in
 * for a speaker who starts with common words and writes down the forms that come to mind first:
 *
 *  1. Go through the nouns of the training part, the most frequent first. Which written words are
 *     forms of one noun is what the linguists noted in the treebank.
 *  2. Take a noun when the text has it in its dictionary form and in at least 3 other forms that
 *     differ from it only at the ends.
 *  3. Teach its 8 most frequent forms.
 *  4. Skip a noun when more than half of its endings have been taught already.
 *  5. Stop after 3 nouns, and do the same with verbs, up to 2.
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { compareWords, defaultLanguage, deriveOp, tokenize, wordKey, type LanguageSettings } from '@spellseed/core';
import { fetchPinned } from './download.ts';
import { languages } from './languages.ts';
import type { TaughtWord } from './teacher.ts';
import { wordFamilies } from './treebank.ts';

const LESSONS = [['NOUN', 3], ['VERB', 2]] as const;
const MOST_FORMS = 8;
const LEAST_FORMS = 3;

/** The word as the program would store it, or null when it is not one word. */
function asOneWord(written: string, language: LanguageSettings): string | null {
  const tokens = [...tokenize(written, language)];
  const [token] = tokens;
  return tokens.length === 1 && token!.start === 0 && token!.end === written.length ? wordKey(token!.word, language.casing) : null;
}

/** What is taken off and put on, as text, or null when the forms have too little in common for a rule. */
function endingOf(word: string, form: string): string | null {
  const result = deriveOp(word, form);
  return 'op' in result ? JSON.stringify([result.op.pre, result.op.suf]) : null;
}

export function chooseTaught(conllu: string, language: LanguageSettings): TaughtWord[] {
  const chosen: TaughtWord[] = [];
  const known = new Set<string>();
  for (const [kind, most] of LESSONS) {
    let taken = 0;
    for (const { word, forms } of regularWords(wordFamilies(conllu, kind), language)) {
      if (taken === most) break;
      const endings = forms.map((form) => endingOf(word, form)!);
      if (endings.filter((ending) => known.has(ending)).length * 2 > endings.length) continue;
      for (const ending of endings) known.add(ending);
      chosen.push({ word, forms });
      taken++;
    }
  }
  return chosen;
}

/** Steps 1 to 3: words with enough forms, the most frequent word first and its most frequent form first. */
function regularWords(families: Map<string, Map<string, number>>, language: LanguageSettings): TaughtWord[] {
  const words: (TaughtWord & { size: number })[] = [];
  for (const [lemma, written] of families) {
    const word = asOneWord(lemma, language);
    if (word === null) continue;
    const counts = new Map<string, number>();
    for (const [surface, count] of written) {
      const form = asOneWord(surface, language);
      if (form !== null) counts.set(form, (counts.get(form) ?? 0) + count);
    }
    if (!counts.has(word)) continue;
    const forms = [...counts]
      .filter(([form]) => form !== word && endingOf(word, form) !== null)
      .sort((a, b) => b[1] - a[1] || compareWords(a[0], b[0]))
      .slice(0, MOST_FORMS)
      .map(([form]) => form);
    if (forms.length >= LEAST_FORMS) words.push({ word, forms, size: [...counts.values()].reduce((a, b) => a + b, 0) });
  }
  return words.sort((a, b) => b.size - a.size || compareWords(a.word, b.word));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lines: string[] = [];
  for (const { tag, treebank, judge } of languages) {
    if (!judge) continue;
    const conllu = new TextDecoder().decode(await fetchPinned(treebank, treebank.train));
    const words = chooseTaught(conllu, defaultLanguage(tag)).map((word) => `    ${JSON.stringify(word)}`);
    // Some treebanks do not say which forms belong to one word.
    if (words.length === 0) continue;
    lines.push(`  ${JSON.stringify(tag)}: [\n${words.join(',\n')}\n  ]`);
  }
  await writeFile(new URL('../taught.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
}
