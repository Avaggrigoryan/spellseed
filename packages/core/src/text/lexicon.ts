import type { Block, Lexicon, Project, Sample, WordEntry } from '../types.ts';
import { capitalized, compareWords, lowerCase, upperCase, type Casing } from '../util.ts';
import { characterTable } from './characters.ts';
import { normalizeTexts } from './normalize.ts';
import { scanWords } from './scan.ts';
import { PALOCHKA, SMALL_PALOCHKA } from './scripts.ts';
import { wordCleaner } from './words.ts';

const BLOCK_WORDS = 500;
const SAMPLES = 3;

/** Where a word has capitals: nowhere, at the front, everywhere, or in other places too. */
export type Shape = 'lower' | 'title' | 'upper' | 'mixed';

const CAPITAL = /[\p{Lu}\p{Lt}]/u;
/**
 * Palochka looks the same large and small, and most text has the capital in all places. The apostrophe ꞌ has a capital
 * that hardly anybody uses.
 */
const WITHOUT_CASE = new RegExp(`[^\\p{Lu}\\p{Lt}\\p{Ll}]|${PALOCHKA}|ꞌ`, 'gu');

/** One capital alone counts as "title": it is how a one-letter word looks at the start of a sentence. */
export function shapeOf(word: string, casing: Casing): Shape {
  if (casing === 'none' || !CAPITAL.test(word)) return 'lower';
  const cased = word.replace(WITHOUT_CASE, '');
  if (!CAPITAL.test(cased)) return 'lower';
  if (/^[\p{Lu}\p{Lt}]\p{Ll}*$/u.test(cased)) return 'title';
  return [...cased].every((letter) => CAPITAL.test(letter) || hasNoCapital(letter, casing)) ? 'upper' : 'mixed';
}

/** Such a letter stays small when all others are capitals: "ԼևՈՆ", "STRAßE". */
function hasNoCapital(letter: string, casing: Casing): boolean {
  const capital = upperCase(letter, casing);
  return capital === letter || [...capital].length > 1;
}

/** The key that groups all capitalisations of a word. */
export function wordKey(word: string, casing: Casing): string {
  // J̌ has no composed form but ǰ does, so lower case can need composing again.
  return lowerCase(word, casing).normalize('NFC');
}

/** A word in small letters, as it stands in the dictionary. Of palochka, which looks the same, the dictionary has only the capital. */
export function smallLetters(word: string, casing: Casing): string {
  const key = wordKey(word, casing);
  return word.includes(PALOCHKA) ? key.replaceAll(SMALL_PALOCHKA, PALOCHKA) : key;
}

type Counts = Pick<WordEntry, 'lower' | 'title' | 'mixed' | 'titleMid'>;

/** How the dictionary has a word that the texts have in these ways. Null when they only have it where a capital says nothing. */
export function dictionaryShape({ lower, title, mixed, titleMid }: Counts): Shape | null {
  // One "isizulu" must not outweigh fifty times "isiZulu", which does not pass with it.
  if (lower > 0) return mixed > lower + title ? 'mixed' : 'lower';
  // Nor one "Iphone" fifty times "iPhone".
  if (mixed > titleMid) return 'mixed';
  return titleMid > 0 ? 'title' : null;
}

/** Dutch begins a sentence with "IJs" for "ijs". */
const DUTCH_START = /^IJ\p{Ll}+$/u;

/** One spelling of an entry, capitals included. */
interface Spelling {
  entry: number;
  word: string;
  shape: Shape;
  count: number;
  /** How often it stands elsewhere than at the start of a sentence. */
  mid: number;
}

class LexiconBuilder {
  readonly entries: WordEntry[] = [];
  readonly byKey = new Map<string, number>();
  readonly #casing: Casing;
  readonly #cleanWord: (surface: string) => string;
  /** By the word exactly as it stands in the text, so that all string work is done once per spelling. */
  readonly #spellings = new Map<string, Spelling>();

  constructor(project: Project) {
    this.#casing = project.language.casing;
    this.#cleanWord = wordCleaner(project.language, project.clean.fixMixedScripts);
  }

  spelling(surface: string): Spelling {
    let spelling = this.#spellings.get(surface);
    if (spelling !== undefined) return spelling;
    const word = this.#cleanWord(surface);
    spelling = this.#spellings.get(word);
    if (spelling === undefined) {
      spelling = { entry: this.#entryFor(word), word, shape: shapeOf(word, this.#casing), count: 0, mid: 0 };
      this.#spellings.set(word, spelling);
    }
    this.#spellings.set(surface, spelling);
    return spelling;
  }

  #entryFor(word: string): number {
    const key = wordKey(word, this.#casing);
    let id = this.byKey.get(key);
    if (id === undefined) {
      id = this.entries.length;
      this.byKey.set(key, id);
      this.entries.push({
        id, word: key, key, count: 0, lower: 0, title: 0, upper: 0, mixed: 0, titleMid: 0,
        caseGuess: false, sources: [], samples: [],
      });
    }
    return id;
  }

  /** Chooses the dictionary spelling of every entry, once everything has been counted. */
  finish(): WordEntry[] {
    /** Spellings such as "IsiZulu" whose word was seen as "isiZulu" too. */
    const small = new Set<string>();
    /** Words such as "ijs", whose capitals inside only say that a sentence begins. */
    const dutch = new Set<WordEntry>();
    for (const spelling of this.#spellings.values()) {
      const entry = this.entries[spelling.entry]!;
      if (this.#atStart(spelling) !== spelling.word) small.add(this.#atStart(spelling));
      if (entry.lower > 0 && spelling.mid <= entry.lower && DUTCH_START.test(spelling.word)) dutch.add(entry);
    }
    const best = new Map<number, { word: string; count: number }>();
    // Both keys of a respelled word lead to the same object, hence the Set.
    for (const spelling of new Set(this.#spellings.values())) {
      const { word, entry, count } = spelling;
      const seen = this.entries[entry]!;
      // As with "Rose" and "rose", the small letter wins once it was seen, and speaks for both.
      if (spelling.shape !== (dutch.has(seen) ? 'lower' : dictionaryShape(seen)) || small.has(word)) continue;
      const capital = this.#atStart(spelling);
      const all = count + (capital === word ? 0 : (this.#spellings.get(capital)?.count ?? 0));
      const other = best.get(entry);
      if (other === undefined || all > other.count || (all === other.count && compareWords(word, other.word) < 0)) {
        best.set(entry, { word, count: all });
      }
    }
    for (const entry of this.entries) {
      const spelling = best.get(entry.id);
      if (spelling === undefined) {
        entry.caseGuess = true;
        if (entry.key.includes(SMALL_PALOCHKA)) entry.word = this.#cleanWord(entry.key);
      } else entry.word = spelling.word;
    }
    return this.entries;
  }

  /** How a word with capitals inside begins a sentence: "IsiZulu" for "isiZulu". Other words stay as they are. */
  #atStart({ word, shape }: Spelling): string {
    return shape === 'mixed' ? capitalized(word, this.#casing) : word;
  }
}

/** Growing list of 32-bit numbers. */
class NumberList {
  #data = new Uint32Array(1024);
  length = 0;

  push(value: number): void {
    if (this.length === this.#data.length) {
      const larger = new Uint32Array(this.#data.length * 2);
      larger.set(this.#data);
      this.#data = larger;
    }
    this.#data[this.length++] = value;
  }

  toArray(): Uint32Array {
    return this.#data.slice(0, this.length);
  }
}

/** Keeps the first places a word was seen, but makes room for one from another source. */
function addSample(samples: Sample[], sample: Sample, isNewSource: boolean): void {
  if (samples.length < SAMPLES) samples.push(sample);
  else if (isNewSource && samples[SAMPLES - 1]!.source === samples[SAMPLES - 2]!.source) samples[SAMPLES - 1] = sample;
}

/** Cuts the words of one source into runs of about 500, all of nearly the same length. */
function blocksOf(source: number, start: number, end: number): Block[] {
  const words = end - start;
  if (words === 0) return [];
  const count = Math.max(1, Math.round(words / BLOCK_WORDS));
  return Array.from({ length: count }, (_, i) => ({
    source,
    start: start + Math.floor((words * i) / count),
    end: start + Math.floor((words * (i + 1)) / count),
  }));
}

/** Words of a project whose texts were not shared. The spelling is all we know about their capitals. */
function addSharedCounts(builder: LexiconBuilder, counts: ReadonlyMap<string, number>): void {
  for (const word of [...counts.keys()].sort(compareWords)) {
    const spelling = builder.spelling(word.normalize('NFC'));
    const entry = builder.entries[spelling.entry]!;
    // Some texts may be here after all; their words are part of the shared counts already.
    const missing = Math.floor(counts.get(word)!) - entry.count;
    if (!(missing > 0)) continue;
    entry.count += missing;
    spelling.count += missing;
    spelling.mid += missing;
    entry[spelling.shape] += missing;
    if (spelling.shape === 'title') entry.titleMid += missing;
  }
}

/** Cleans all texts, cuts them into words and counts them. Entries are in order of first appearance. */
export function buildLexicon(project: Project): Lexicon {
  const { language, sources } = project;
  const texts = normalizeTexts(
    sources.map(({ id, text }) => ({ id, text: text ?? '' })),
    language,
    project.clean,
  );
  const table = characterTable(language);
  const builder = new LexiconBuilder(project);
  const { entries } = builder;
  const tokens = new NumberList();
  const blocks: Block[] = [];

  const lexiconSources = sources.map((source, index) => {
    const text = texts[index]!;
    const first = tokens.length;
    scanWords(text, table, (start, end, sentenceStart) => {
      const spelling = builder.spelling(text.slice(start, end));
      const entry = entries[spelling.entry]!;
      spelling.count++;
      entry.count++;
      entry[spelling.shape]++;
      if (!sentenceStart) {
        spelling.mid++;
        if (spelling.shape === 'title') entry.titleMid++;
      }
      const isNewSource = entry.sources.length === 0 || entry.sources.at(-1) !== index;
      if (isNewSource) entry.sources.push(index);
      if (isNewSource || entry.samples.length < SAMPLES) addSample(entry.samples, { source: index, start, end }, isNewSource);
      tokens.push(entry.id);
    });
    blocks.push(...blocksOf(index, first, tokens.length));
    const words = tokens.length - first;
    return { id: source.id, title: source.title, text, tokens: source.text === undefined ? source.words : words };
  });

  const textsMissing = sources.length === 0 || sources.some(({ text }) => text === undefined);
  if (project.sharedCounts !== undefined && textsMissing) addSharedCounts(builder, project.sharedCounts);
  builder.finish();

  return {
    entries,
    byKey: builder.byKey,
    tokens: tokens.toArray(),
    blocks,
    sources: lexiconSources,
    totalTokens: entries.reduce((sum, entry) => sum + entry.count, 0),
  };
}
