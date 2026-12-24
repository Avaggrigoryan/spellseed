import { tokenize, type Project } from '@spellseed/core';
import type { View } from './view.ts';

/** A piece of a page: a word that is known or not, or what stands between words. */
export type PagePiece = [text: string, known?: boolean];

/** A stretch of the user's own text, ready to be drawn with its squiggles. */
export interface Page {
  /** How many different pages there are. 0 when the project came without its texts. */
  pages: number;
  source: string;
  pieces: PagePiece[];
  words: number;
  underlined: number;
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

/** Steps through 0 … total-1 with big strides, so that neighbouring numbers show different parts of the text. */
export function spread(at: number, total: number): number {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  let stride = Math.max(1, Math.round(total * 0.618));
  while (gcd(stride, total) !== 1) stride++;
  return (at * stride) % total;
}

export function pageAt(project: Project, view: View, at: number): Page {
  const texts = view.lexicon.sources.filter((source) => source.tokens > 0 && source.text !== '');
  const counts = texts.map((source) => Math.max(1, Math.round(source.text.length / LENGTH)));
  const pages = counts.reduce((sum, count) => sum + count, 0);
  if (pages === 0) return { pages, source: '', pieces: [], words: 0, underlined: 0 };

  let page = spread(at % pages, pages);
  let index = 0;
  while (page >= counts[index]!) page -= counts[index++]!;
  const { text, title } = texts[index]!;
  const step = text.length / counts[index]!;
  const passage = text.slice(breakAfter(text, Math.floor(page * step)), breakAfter(text, Math.floor((page + 1) * step))).trim();

  const pieces: PagePiece[] = [];
  let end = 0;
  let words = 0;
  let underlined = 0;
  for (const token of tokenize(passage, project.language)) {
    if (token.start > end) pieces.push([passage.slice(end, token.start)]);
    const known = view.accepts(token.word);
    pieces.push([passage.slice(token.start, token.end), known]);
    end = token.end;
    words++;
    if (!known) underlined++;
  }
  if (end < passage.length) pieces.push([passage.slice(end)]);
  return { pages, source: title, pieces, words, underlined };
}
