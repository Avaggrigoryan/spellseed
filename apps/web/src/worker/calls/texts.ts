import { addSources, newSource, removeSource, wordKey, type Source } from '@spellseed/core';
import type { CallTable } from '../context.ts';
import { effectOf, type CleaningDraft } from '../effect.ts';
import { entriesWith, isOpen, letterFacts } from '../letters.ts';
import { readList, readText } from '../reading.ts';
import { linesOf, textFacts } from '../text-facts.ts';

interface FileContent {
  name: string;
  bytes: Uint8Array;
  /** Chosen by the user from the previews. */
  encoding?: string | undefined;
}

/** What the worker does for the places "Texts" and "Letters". */
export const textCalls = {
  /** Reads one file. A file that cannot be read is an answer too, so that the others go on. */
  readText: ({ project }, file: FileContent) => readText(project, file),
  /** The same for a list of words. */
  readList: ({ project, view }, file: FileContent) =>
    readList(project, (word) => view.lexicon.byKey.has(wordKey(word, project.language.casing)), file),
  pastedText: ({ project }, { title, text }: { title: string; text: string }) => newSource({ title, text }, project.language),
  /** The word counts of a project that came without some of its texts, once these are added. undefined when there are none. */
  sharedCountsWith: ({ project }, { added }: { added: Source[] }) => addSources(project, added).sharedCounts,
  /** The same once a text is taken out. */
  sharedCountsWithout: ({ project }, { id }: { id: string }) => removeSource(project, id).sharedCounts,
  textFacts: ({ project, view }) => textFacts(project, view),
  textLines: ({ project }, { keys }: { keys: string[] }) => linesOf(project, keys),
  letterFacts: ({ project, view }) => letterFacts(project, view),
  /** What would change in the texts under other settings. */
  cleaningEffect: ({ project, view }, draft: CleaningDraft) => effectOf(project, view, draft),
  /** The words nobody has decided about that contain one of these characters. */
  openWordsWith: ({ project, view }, { letters }: { letters: string[] }) =>
    entriesWith(view.lexicon, letters)
      .filter(({ id }) => isOpen(view.states[id]!))
      .map(({ word }) => word),
} satisfies CallTable;
