import { readDictionaryPackage, writeDictionaryPackage, type DictionaryPackage, type FoundDictionary, type NamedFile } from '@spellseed/core';
import type { CallTable } from '../context.ts';
import { auditFresh, effectOf, keepDictionary, keepText, shopFor, type Changes, type FreshText, type OpenedFiles } from '../dictionary.ts';
import { askHunspell } from '../engine.ts';
import { readPlainText } from '../reading.ts';

/** The dictionary by its number, and what has been done to it so far. */
export interface AboutDictionary {
  dictionary: number;
  changes: Changes;
  /** Language tag, when it is known. */
  tag?: string | undefined;
}

/** What the worker does for the place "Repair a dictionary". It does not need a project. */
export const repairCalls = {
  readDictionary: (_, { files }: { files: NamedFile[] }) => readDictionaryPackage(files),
  /** The files and the text are sent once. Every other call names them, and fails with "not-kept" when they are gone. */
  keepDictionary: (_, files: OpenedFiles) => keepDictionary(files),
  keepText: (_, text: FreshText) => keepText(text),
  readFreshText: (_, file: { name: string; bytes: Uint8Array; encoding?: string | undefined }) => readPlainText(file),

  dictionaryFacts: (_, { dictionary, changes, tag }: AboutDictionary) => shopFor(dictionary).facts(changes, tag),
  repairEffect: (_, { dictionary, changes }: AboutDictionary) => effectOf(shopFor(dictionary), changes),
  auditFresh: ({ progress }, { dictionary, changes, tag, text }: AboutDictionary & { text: number }) =>
    auditFresh(shopFor(dictionary), dictionary, changes, tag, text, progress),
  checkFresh: async (_, { dictionary, changes, words }: AboutDictionary & { words: string[] }) =>
    askHunspell((await shopFor(dictionary).edited(changes)).files, (hunspell) => words.map((word) => hunspell.check(word))),
  writeDictionary: async (_, { dictionary, changes, pkg, found }: AboutDictionary & { pkg: DictionaryPackage; found: FoundDictionary }) =>
    writeDictionaryPackage(pkg, found, (await shopFor(dictionary).edited(changes)).files),
} satisfies CallTable;
