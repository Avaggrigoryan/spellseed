import type { Block, Lexicon, Project, Sample, WordEntry } from '../types.ts';
import { compareWords, lowerCase, titleCase, type Casing } from '../util.ts';
import { characterTable } from './characters.ts';
import { normalizeTexts } from './normalize.ts';
import { scanWords } from './scan.ts';
import { PALOCHKA } from './scripts.ts';
import { wordCleaner } from './words.ts';

const BLOCK_WORDS = 500;
const SAMPLES = 3;

type Shape = 'lower' | 'title' | 'upper' | 'mixed';

const CAPITAL = /[\p{Lu}\p{Lt}]/u;
/** Palochka looks the same large and small, and most text has the capital in all places. */
const WITHOUT_CASE = new RegExp(`[^\\p{Lu}\\p{Lt}\\p{Ll}]|${PALOCHKA}`, 'gu');

/** One capital alone counts as "title": it is how a one-letter word looks at the start of a sentence. */
function shapeOf(word: string, casing: Casing): Shape {
  if (casing === 'none' || !CAPITAL.test(word)) return 'lower';
  const cased = word.replace(WITHOUT_CASE, '');
  if (!CAPITAL.test(cased)) return 'lower';
  if (/^[\p{Lu}\p{Lt}]\p{Ll}*$/u.test(cased)) return 'title';
  return /^\p{Lu}+$/u.test(cased) ? 'upper' : 'mixed';
}

/** The key that groups all capitalisations of a word. */
export function wordKey(word: string, casing: Casing): string {
  // J̌ has no composed form but ǰ does, so lower case can need composing again.
  return lowerCase(word, casing).normalize('NFC');
}

/** One spelling of an entry, capitals included. */
interface Spelling {
  entry: number;
  word: string;
  shape: Shape;
  count: number;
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
      spelling = { entry: this.#entryFor(word), word, shape: shapeOf(word, this.#casing), count: 0 };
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
    for (const spelling of this.#spellings.values()) if (this.#atStart(spelling) !== spelling.word) small.add(this.#atStart(spelling));
    const best = new Map<number, { word: string; count: number }>();
    // Both keys of a respelled word lead to the same object, hence the Set.
    for (const spelling of new Set(this.#spellings.values())) {
      const { word, entry, count } = spelling;
      // As with "Rose" and "rose", the small letter wins once it was seen, and speaks for both.
      if (spelling.shape !== this.#dictionaryShape(this.entries[entry]!) || small.has(word)) continue;
      const capital = this.#atStart(spelling);
      const all = count + (capital === word ? 0 : (this.#spellings.get(capital)?.count ?? 0));
      const other = best.get(entry);
      if (other === undefined || all > other.count || (all === other.count && compareWords(word, other.word) < 0)) {
        best.set(entry, { word, count: all });
      }
    }
    for (const entry of this.entries) {
      const spelling = best.get(entry.id);
      if (spelling === undefined) entry.caseGuess = true;
      else entry.word = spelling.word;
    }
    return this.entries;
  }

  /** How a word with capitals inside begins a sentence: "IsiZulu" for "isiZulu". Other words stay as they are. */
  #atStart({ word, shape }: Spelling): string {
    return shape === 'mixed' ? titleCase(word, this.#casing) : word;
  }

  /** Null when the word was only seen where a capital says nothing. */
  #dictionaryShape(entry: WordEntry): Shape | null {
    if (entry.lower > 0) return 'lower';
    // One "Iphone" must not outweigh fifty times "iPhone".
    if (entry.mixed > entry.titleMid) return 'mixed';
    return entry.titleMid > 0 ? 'title' : null;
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
      if (spelling.shape === 'title' && !sentenceStart) entry.titleMid++;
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
