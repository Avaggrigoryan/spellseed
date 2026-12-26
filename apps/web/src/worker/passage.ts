import { acceptedAs, tokenize, wordKey, type Project } from '@spellseed/core';
import type { View } from './view.ts';

/**
 * A piece of a page: a word, which is known or not, or what stands between words. `word` is its spelling in the word
 * list, where the text may have a capital.
 */
export type PagePiece = [text: string, known?: boolean, word?: string];

/** A stretch of the user's own text, ready to be drawn with its squiggles. */
export interface Page {
  /** How many different pages there are. 0 when the project came without its texts. */
  pages: number;
  /** Which one this is, in the order that jumps through all texts. */
  at: number;
  source: string;
  pieces: PagePiece[];
  words: number;
  underlined: number;
  /** How many of the underlined ones somebody said no to. They are meant to stay underlined. */
  refused: number;
}

/** About 140 words of most languages. */
const LENGTH = 800;

/** The first sensible place to begin after `from`: a new line, or a new sentence, or at least a new word. */
function breakAfter(text: string, from: number): number {
  if (from <= 0) return 0;
  if (from >= text.length) return text.length;
  const near = text.slice(from, from + LENGTH / 2);
  const line = near.indexOf('\n');
  if (line >= 0) return from + line + 1;
  const sentence = /[.!?…։؟۔।॥።]["'”’»)\]]*\s+/u.exec(near);
  if (sentence) return from + sentence.index + sentence[0].length;
  const space = /\s+/.exec(near);
  return space ? from + space.index + space[0].length : from;
}

function strideThrough(total: number): number {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  let stride = Math.max(1, Math.round(total * 0.618));
  while (gcd(stride, total) !== 1) stride++;
  return stride;
}

/** Steps through 0 … total-1 with big strides, so that neighbouring numbers show different parts of the text. */
export const spread = (at: number, total: number): number => (at * strideThrough(total)) % total;

/** Which step of `spread` leads to a page. */
function stepTo(page: number, total: number): number {
  const stride = strideThrough(total);
  let step = 0;
  for (let reached = 0; reached !== page; reached = (reached + stride) % total) step++;
  return step;
}

/** The texts that can be shown, each with the number of pages it fills. */
function shelf(view: View) {
  return view.lexicon.sources.flatMap(({ text, title, tokens }, source) =>
    tokens > 0 && text !== '' ? [{ source, title, text, pages: Math.max(1, Math.round(text.length / LENGTH)) }] : [],
  );
}

type Shelved = ReturnType<typeof shelf>[number];

/** Where page `page` of a text begins. */
const startOf = ({ text, pages }: Shelved, page: number) => breakAfter(text, Math.floor((page * text.length) / pages));

/** The page on which a word stands, counted through all texts, or null when it is in none of them. */
function pageWith(project: Project, view: View, texts: readonly Shelved[], word: string): number | null {
  const id = view.lexicon.byKey.get(wordKey(word, project.language.casing));
  for (const sample of id === undefined ? [] : view.lexicon.entries[id]!.samples) {
    const index = texts.findIndex(({ source }) => source === sample.source);
    if (index < 0) continue;
    const { text, pages } = texts[index]!;
    let page = Math.min(pages - 1, Math.floor((sample.start * pages) / text.length));
    while (page > 0 && startOf(texts[index]!, page) > sample.start) page--;
    return texts.slice(0, index).reduce((sum, before) => sum + before.pages, page);
  }
  return null;
}

/** Page number `at` in an order that jumps through all texts, or the page on which `word` stands. */
export function pageAt(project: Project, view: View, at: number, word?: string | null): Page {
  const texts = shelf(view);
  const pages = texts.reduce((sum, text) => sum + text.pages, 0);
  if (pages === 0) return { pages, at: 0, source: '', pieces: [], words: 0, underlined: 0, refused: 0 };

  const found = word ? pageWith(project, view, texts, word) : null;
  const step = found === null ? at % pages : stepTo(found, pages);
  let page = found ?? spread(step, pages);
  let index = 0;
  while (page >= texts[index]!.pages) page -= texts[index++]!.pages;
  const shown = texts[index]!;
  const passage = shown.text.slice(startOf(shown, page), startOf(shown, page + 1)).trim();

  const { lexicon, states, coverage } = view;
  const pieces: PagePiece[] = [];
  let end = 0;
  let words = 0;
  let underlined = 0;
  let refused = 0;
  for (const token of tokenize(passage, project.language, project.clean)) {
    if (token.start > end) pieces.push([passage.slice(end, token.start)]);
    const id = lexicon.byKey.get(wordKey(token.word, project.language.casing));
    const isKnown = id !== undefined && coverage.known[id] === 1;
    // "Lagos" passes where somebody said yes to it, whatever they think of "lagos".
    const name = isKnown ? undefined : acceptedAs(token.word, project);
    const known = isKnown || name !== undefined;
    pieces.push([passage.slice(token.start, token.end), known, name?.word ?? (id === undefined ? token.word : lexicon.entries[id]!.word)]);
    end = token.end;
    words++;
    if (!known) underlined++;
    if (!known && id !== undefined && states[id] === 'no') refused++;
  }
  if (end < passage.length) pieces.push([passage.slice(end)]);
  return { pages, at: step, source: shown.title, pieces, words, underlined, refused };
}
