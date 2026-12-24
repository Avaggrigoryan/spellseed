import type { LanguageSettings, Lexicon, Project, Source, SourceNote } from '../types.ts';
import { compareWords } from '../util.ts';
import { APOSTROPHES, IGNORED, LETTER, MARK, SPACE, characterTable, type CharacterTable } from './characters.ts';
import { LEAST_LETTERS, ProfileFit, findForeignPassages } from './foreign.ts';
import { composeText, lineKey, repeatedLines, withoutExcludedLines } from './normalize.ts';
import { scanWords } from './scan.ts';
import { scriptCounts } from './scripts.ts';
import { sha256 } from './sha256.ts';
import { countTrigrams, lettersOnly, makeProfile } from './trigrams.ts';

export interface NewSource extends Pick<Source, 'title' | 'author' | 'licence' | 'permission'> {
  text: string;
  /** Default true. */
  shareText?: boolean;
}

/**
 * Makes a source from text. Its id comes from the text itself, so adding the same text twice gives
 * the same id, and two people who add it get the same file name.
 */
export function newSource({ text: raw, shareText = true, ...details }: NewSource, language: LanguageSettings): Source {
  const text = raw.replace(/\p{Surrogate}/gu, '\ufffd').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const hash = sha256(text);
  let words = 0;
  scanWords(composeText(text), characterTable(language), () => words++);
  return { id: hash.slice(0, 12), ...details, text, shareText, sha256: hash, words };
}

const EXAMPLES = 3;
const EXAMPLE_LENGTH = 120;
const FEW_WORDS = 30;
/** Below the first number, a comparison of whole sources is guesswork; past the second, more changes nothing. */
const LETTERS_TO_COMPARE = 1500;
const LETTERS_COMPARED = 100_000;
/**
 * How much worse a source must fit the profile of all others than its own. Halves of one text differ
 * by up to 0.6, two dialects or spellings by 0.4 to 0.9, different languages by 0.8 and more.
 */
const UNLIKE = 0.8;

function clip(text: string): string {
  const chars = [...text.trim().slice(0, EXAMPLE_LENGTH * 2)];
  return chars.length <= EXAMPLE_LENGTH ? chars.join('') : `${chars.slice(0, EXAMPLE_LENGTH).join('')}…`;
}

function mostFrequent(counts: ReadonlyMap<string, number>): string[] {
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || compareWords(a, b))
    .slice(0, EXAMPLES)
    .map(([word]) => word);
}

interface Line {
  text: string;
  letters: number;
  /** Everything but white space and marks. */
  visible: number;
}

function readLines(text: string, table: CharacterTable): Line[] {
  return text.split('\n').map((line) => {
    let letters = 0;
    let visible = 0;
    for (let i = 0; i < line.length; i++) {
      const codePoint = line.codePointAt(i)!;
      if (codePoint > 0xffff) i++;
      const kind = table.of(codePoint);
      if (kind === LETTER) letters++;
      if (kind !== SPACE && kind !== MARK && kind !== IGNORED) visible++;
    }
    return { text: line, letters, visible };
  });
}

interface Passage {
  source: number;
  /** Line numbers, counted from 1. */
  lines: number[];
  text: string;
}

/** Lines, except that neighbouring short lines (verse, subtitles) are taken together until they say enough. */
function passagesOf(lines: readonly Line[], source: number): Passage[] {
  const passages: Passage[] = [];
  let open: Passage = { source, lines: [], text: '' };
  let letters = 0;
  const close = () => {
    if (letters >= LEAST_LETTERS) passages.push(open);
    open = { source, lines: [], text: '' };
    letters = 0;
  };
  lines.forEach((line, index) => {
    if (line.letters === 0 || line.letters >= LEAST_LETTERS) close();
    if (line.letters === 0) return;
    open.lines.push(index + 1);
    open.text += open.text === '' ? line.text : `\n${line.text}`;
    letters += line.letters;
    if (letters >= LEAST_LETTERS) close();
  });
  close();
  return passages;
}

/** What is odd in a source, as far as it can be seen without knowing the language. */
export function checkSources(project: Project, lexicon: Lexicon): SourceNote[] {
  const { language, sources } = project;
  // Line numbers belong to the text as it was added, so this works on that and not on the cleaned one.
  const texts = withoutExcludedLines(
    sources.map(({ id, text }) => ({ id, text: composeText(text ?? '') })),
    project.clean.excludedLines,
  );
  const table = characterTable(language);
  const lines = texts.map((text) => readLines(text, table));
  const available = sources.flatMap(({ text }, index) => (text === undefined ? [] : [index]));

  const notes = [
    ...shortSources(available, lexicon),
    ...symbolSources(lines),
    ...repetitions(texts, lines, language),
    ...foreignPassages(lines, language),
    ...unlikeOthers(texts, lexicon),
    ...oddWords(texts, language, table),
  ];
  // By source; within a source the order above stays.
  return notes
    .sort((a, b) => a.source - b.source)
    .map(({ kind, source, lines: numbers, ...rest }) => {
      const { id } = sources[source]!;
      return { kind, source: id, lines: numbers.map((line) => lineKey(id, line)), ...rest };
    });
}

/** A note before ids are filled in. */
type Draft = Omit<SourceNote, 'source' | 'lines'> & { source: number; lines: number[] };

function shortSources(available: readonly number[], lexicon: Lexicon): Draft[] {
  return available
    .filter((source) => lexicon.sources[source]!.tokens < FEW_WORDS)
    .map((source) => {
      const { tokens, text } = lexicon.sources[source]!;
      const examples = text.trim() === '' ? [] : [clip(text)];
      return { kind: 'short', source, lines: [], examples, count: tokens };
    });
}

/** Tables of numbers, program code, or text in a font of its own that turns to garbage without it. */
function symbolSources(lines: readonly Line[][]): Draft[] {
  return lines.flatMap((sourceLines, source): Draft[] => {
    const letters = sourceLines.reduce((sum, line) => sum + line.letters, 0);
    const visible = sourceLines.reduce((sum, line) => sum + line.visible, 0);
    if (visible < LEAST_LETTERS || letters * 2 >= visible) return [];
    const odd = sourceLines.flatMap((line, index) => (line.letters * 2 < line.visible ? [index + 1] : []));
    const examples = odd.slice(0, EXAMPLES).map((line) => clip(sourceLines[line - 1]!.text));
    return [{ kind: 'mostly-symbols', source, lines: odd, examples, count: odd.length }];
  });
}

function repetitions(texts: readonly string[], lines: readonly Line[][], language: LanguageSettings): Draft[] {
  const bySource = new Map<number, number[]>();
  for (const { text, line } of repeatedLines(texts, language)) {
    if (!bySource.has(text)) bySource.set(text, []);
    bySource.get(text)!.push(line);
  }
  return [...bySource].map(([source, numbers]) => {
    const counts = new Map<string, number>();
    for (const line of numbers) {
      const text = clip(lines[source]![line - 1]!.text);
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
    return { kind: 'repeated-lines', source, lines: numbers, examples: mostFrequent(counts), count: numbers.length };
  });
}

function foreignPassages(lines: readonly Line[][], language: LanguageSettings): Draft[] {
  const passages = lines.flatMap((sourceLines, source) => passagesOf(sourceLines, source));
  const drafts = new Map<string, Draft>();
  for (const { index, looksLike } of findForeignPassages(passages.map(({ text }) => text), language.tag)) {
    const { source, lines: numbers, text } = passages[index]!;
    const key = `${source} ${looksLike ?? ''}`;
    let draft = drafts.get(key);
    if (draft === undefined) {
      draft = { kind: 'foreign', source, lines: [], examples: [], count: 0 };
      if (looksLike !== undefined) draft.looksLike = looksLike;
      drafts.set(key, draft);
    }
    draft.lines.push(...numbers);
    draft.count += numbers.length;
    if (draft.examples.length < EXAMPLES) draft.examples.push(clip(text));
  }
  return [...drafts.values()];
}

/** Another dialect, another spelling, or another language that has no profile. */
function unlikeOthers(texts: readonly string[], lexicon: Lexicon): Draft[] {
  const large = texts
    .map((text, source) => ({ source, letters: lettersOnly(text.slice(0, LETTERS_COMPARED)) }))
    .filter(({ letters }) => letters.length >= LETTERS_TO_COMPARE)
    .map((entry) => ({ ...entry, counts: countTrigrams([entry.letters]) }));
  if (large.length < 2) return [];
  const total = new Map<string, number>();
  for (const { counts } of large) for (const [trigram, n] of counts) total.set(trigram, (total.get(trigram) ?? 0) + n);

  // Of two sources that differ, only the smaller one is called the odd one out.
  const [first, second] = large as [(typeof large)[0], (typeof large)[0]];
  const candidates = large.length > 2 ? large : [first.letters.length < second.letters.length ? first : second];
  return candidates.flatMap(({ source, letters, counts }): Draft[] => {
    const others = new Map<string, number>();
    for (const [trigram, n] of total) {
      const rest = n - (counts.get(trigram) ?? 0);
      if (rest > 0) others.set(trigram, rest);
    }
    const difference = new ProfileFit(makeProfile(counts)).of(letters) - new ProfileFit(makeProfile(others)).of(letters);
    if (difference <= UNLIKE) return [];
    const { text, tokens } = lexicon.sources[source]!;
    return [{ kind: 'unlike-others', source, lines: [], examples: [clip(text)], count: tokens }];
  });
}

/** Words typed with different apostrophes, and words with letters of two scripts. */
function oddWords(texts: readonly string[], language: LanguageSettings, table: CharacterTable): Draft[] {
  const anyApostrophe = new RegExp(`[${APOSTROPHES}]`, 'gu');
  const total = new Map<string, number>();
  const perSource = texts.map((text) => {
    const surfaces = new Map<string, number>();
    scanWords(text, table, (start, end) => {
      const surface = text.slice(start, end);
      surfaces.set(surface, (surfaces.get(surface) ?? 0) + 1);
    });
    const apostrophes = new Map<string, number>();
    const mixed = new Map<string, number>();
    for (const [surface, count] of surfaces) {
      const typed = surface.match(anyApostrophe);
      if (typed !== null) {
        apostrophes.set(surface, count);
        for (const char of new Set(typed)) total.set(char, (total.get(char) ?? 0) + count);
      }
      if (scriptCounts(surface).size > 1) mixed.set(surface, count);
    }
    return { apostrophes, mixed };
  });

  const [usual] = mostFrequent(total);
  // An apostrophe letter that the language lists beside its apostrophe is a letter like any other.
  const accepted = new Set([...language.wordChars].filter((char) => /\p{L}/u.test(char) && char !== language.apostrophe));
  const drafts: Draft[] = [];
  perSource.forEach(({ apostrophes, mixed }, source) => {
    const unusual = new Map(
      [...apostrophes].filter(([word]) => word.match(anyApostrophe)!.some((char) => char !== usual && !accepted.has(char))),
    );
    for (const [kind, words] of [['mixed-apostrophes', unusual], ['mixed-scripts', mixed]] as const) {
      if (words.size === 0) continue;
      const count = [...words.values()].reduce((sum, n) => sum + n, 0);
      drafts.push({ kind, source, lines: [], examples: mostFrequent(words), count });
    }
  });
  return drafts;
}
