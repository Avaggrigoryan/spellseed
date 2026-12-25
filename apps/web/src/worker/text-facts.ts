import { checkSources, composeText, type Lexicon, type Project, type SourceNote } from '@spellseed/core';
import type { View } from './view.ts';

/** What the place "Texts" says about the texts of the project. */
export interface TextFacts {
  notes: SourceNote[];
  /** Running words of each text as they are counted now, by the id of the text. */
  words: Record<string, number>;
  /** Of all running words, the share that occurs in no other text. null with fewer than two texts. */
  onlyInOneText: number | null;
}

const checked = new WeakMap<Lexicon, SourceNote[]>();

export function textFacts(project: Project, { lexicon }: View): TextFacts {
  // Looking through a million words takes seconds, and only another text or setting changes what is found.
  let notes = checked.get(lexicon);
  if (!notes) checked.set(lexicon, (notes = checkSources(project, lexicon)));

  const { entries, sources, totalTokens } = lexicon;
  let inOne = 0;
  for (const { count, sources: found } of entries) if (found.length === 1) inOne += count;
  const complete = project.sources.every(({ text }) => text !== undefined);
  const withWords = sources.filter(({ tokens }) => tokens > 0).length;
  return {
    notes,
    words: Object.fromEntries(sources.map(({ id, tokens }) => [id, tokens])),
    onlyInOneText: complete && withWords > 1 ? inOne / totalTokens : null,
  };
}

export interface TextLine {
  /** "sourceId:lineNumber", as in `CleanSettings.excludedLines`. */
  key: string;
  line: number;
  text: string;
}

/** The lines behind such keys, as they stand in the text that was added. */
export function linesOf(project: Project, keys: readonly string[]): TextLine[] {
  const texts = new Map<string, string[]>();
  return keys.flatMap((key) => {
    const colon = key.lastIndexOf(':');
    const id = key.slice(0, colon);
    const line = Number(key.slice(colon + 1));
    if (!texts.has(id)) {
      const added = project.sources.find((source) => source.id === id)?.text;
      texts.set(id, added === undefined ? [] : composeText(added).split('\n'));
    }
    const text = texts.get(id)![line - 1];
    return text === undefined ? [] : [{ key, line, text }];
  });
}
