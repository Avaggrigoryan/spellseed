import { compareWords } from '../util.ts';
import type { Genre } from './texts.ts';

/** Puts the mistakes into the texts that real texts have, and writes down what was meant. */

export interface Mistake {
  wrong: string;
  right: string;
  /** "look-alike": a letter from another alphabet that looks the same, which the program can repair by itself. */
  kind: 'typo' | 'look-alike' | 'apostrophe';
  source: Genre;
  count: number;
}

interface Text {
  genre: Genre;
  text: string;
}

const TYPOS = 26;
const LOOK_ALIKES = 8;
/** Cyrillic letters, as they come from a keyboard that was switched too late. */
const DOUBLES: Readonly<Record<string, string>> = { a: 'а', e: 'е', o: 'о', p: 'р', k: 'к' };
/** Three ways to type the glottal stop. The recipes and the school book use the plain one. */
const APOSTROPHES: Partial<Record<Genre, string>> = { news: '’', letters: 'ʼ', songs: '’' };
const WORD = /[\p{L}']+/gu;
const VOWELS = 'aeiouö';

export function plantMistakes(
  texts: Text[],
  valid: ReadonlySet<string>,
  random: () => number,
  header: string,
): Mistake[] {
  const mistakes: Mistake[] = [];
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

  // The story closes with the words it opened with, but for one letter.
  mistakes.push(replaceLast(texts, 'story', 'sirana', 'siruna', 1));
  // Someone who types ng for ŋ does it more than once.
  const [ownWay] = [...countWords(texts.filter(({ genre }) => genre === 'letters'))]
    .filter(([word]) => word.includes('ŋ') && isPlain(word))
    .sort((a, b) => b[1] - a[1] || compareWords(a[0], b[0]));
  if (ownWay) mistakes.push(replaceLast(texts, 'letters', ownWay[0], ownWay[0].replace('ŋ', 'ng'), 2));

  const counts = countWords(texts);
  const frequent = [...counts].filter(([word, n]) => n >= 5 && word.length >= 5 && isPlain(word)).map(([word]) => word);

  const used = new Set(mistakes.map(({ wrong }) => wrong));
  const plant = (count: number, kind: Mistake['kind'], misspell: (word: string) => string): void => {
    for (let planted = 0; planted < count; ) {
      const right = pick(frequent);
      const wrong = misspell(right);
      if (valid.has(wrong) || counts.has(wrong) || used.has(wrong)) continue;
      const genre = replaceOne(texts, right, wrong, random, header);
      if (!genre) continue;
      used.add(wrong);
      mistakes.push({ wrong, right, kind, source: genre, count: 1 });
      planted++;
    }
  };
  plant(TYPOS, 'typo', (word) => slip(word, random));
  plant(LOOK_ALIKES, 'look-alike', (word) => {
    const places = [...word].flatMap((letter, i) => (DOUBLES[letter] ? [i] : []));
    if (places.length === 0) return word;
    const at = pick(places);
    return word.slice(0, at) + DOUBLES[word[at]!] + word.slice(at + 1);
  });

  for (const entry of texts) {
    const sign = APOSTROPHES[entry.genre];
    if (!sign) continue;
    const found = new Map<string, number>();
    entry.text = entry.text.replace(WORD, (word) => {
      if (!word.includes("'")) return word;
      found.set(word, (found.get(word) ?? 0) + 1);
      return word.replaceAll("'", sign);
    });
    for (const [right, count] of found) {
      mistakes.push({ wrong: right.replaceAll("'", sign), right, kind: 'apostrophe', source: entry.genre, count });
    }
  }
  return mistakes;
}

/** One slip of the fingers: two letters swapped, one left out, one typed twice, or the vowel next to it. */
function slip(word: string, random: () => number): string {
  const at = 1 + Math.floor(random() * (word.length - 2));
  const [before, letter, after] = [word.slice(0, at), word[at]!, word.slice(at + 1)];
  switch (Math.floor(random() * 5)) {
    case 0:
      return before + after[0] + letter + after.slice(1);
    case 1:
      return before + after;
    case 2:
      return before + letter + letter + after;
    default:
      // Letters missing from the keyboard are the most common slip of all.
      if (letter === 'ö') return `${before}o${after}`;
      if (letter === 'ŋ') return `${before}n${after}`;
      return VOWELS.includes(letter) ? before + VOWELS[(VOWELS.indexOf(letter) + 1) % VOWELS.length] + after : word;
  }
}

const isPlain = (word: string): boolean => /^\p{Ll}+$/u.test(word);

function countWords(texts: Text[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { text } of texts) for (const [word] of text.matchAll(WORD)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** Where a word stands in a text as a word of its own. */
function placesOf(word: string, text: string): number[] {
  const places: number[] = [];
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
    if (!/[\p{L}']/u.test((text[at - 1] ?? ' ') + (text[at + word.length] ?? ' '))) places.push(at);
  }
  return places;
}

function replaceAt(entry: Text, at: number, right: string, wrong: string): void {
  entry.text = entry.text.slice(0, at) + wrong + entry.text.slice(at + right.length);
}

/** Swaps the last few occurrences in one text. */
function replaceLast(texts: Text[], source: Genre, right: string, wrong: string, most: number): Mistake {
  const entry = texts.find(({ genre }) => genre === source)!;
  const places = placesOf(right, entry.text).slice(-most).reverse();
  for (const at of places) replaceAt(entry, at, right, wrong);
  return { wrong, right, kind: 'typo', source, count: places.length };
}

/** Swaps one occurrence, but none in the page header, which has to stay the same on every page. */
function replaceOne(
  texts: Text[],
  right: string,
  wrong: string,
  random: () => number,
  header: string,
): Genre | undefined {
  const places = texts.flatMap((entry) =>
    placesOf(right, entry.text)
      .filter((at) => !entry.text.startsWith(header, entry.text.lastIndexOf('\n', at) + 1))
      .map((at) => ({ entry, at })),
  );
  const place = places[Math.floor(random() * places.length)];
  if (!place) return undefined;
  replaceAt(place.entry, place.at, right, wrong);
  return place.entry.genre;
}
