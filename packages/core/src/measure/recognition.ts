import type { Lexicon, Pattern, Project, ReviewSettings, WordEntry, WordState } from '../types.ts';
import { passingSpellings, settlingSpellings, usualSpelling } from '../review/spelling.ts';
import { wordKey } from '../text/index.ts';
import { titleCase, upperCase, type Casing } from '../util.ts';
import { indexForms } from './forms.ts';

/** One piece of a hyphenated word, which the dictionary accepts when it knows all pieces. */
interface Piece {
  /** What the dictionary could have to let the piece pass. */
  spellings: string[];
  /** The entry with the same letters, or -1. */
  entry: number;
  isForm: boolean;
  /** The confirmed words in the text from which a pattern makes the piece. */
  bases: number[];
}

/** What follows from lexicon, patterns and language alone. The slow part, but no decision changes it. */
interface Fixed {
  lexicon: Lexicon;
  patterns: readonly Pattern[];
  casing: Casing;
  splitAtHyphen: boolean;
  /** Occurrences by entry id. */
  counts: Uint32Array;
  /** 1 for entries that a pattern makes from a confirmed word. */
  isForm: Uint8Array;
  /** The confirmed words behind entry i that occur in the text: bases[baseStart[i] .. baseStart[i + 1]]. */
  baseStart: Uint32Array;
  bases: Uint32Array;
  /** Only for hyphenated entries, and only when the language splits at hyphens. */
  pieces: Map<number, Piece[]>;
}

interface Part {
  /** The entry whose own spelling lets the piece pass, or -1. */
  id: number;
  /** The dictionary has the piece whatever happens to that entry: from a pattern, or decided in another spelling. */
  listed: boolean;
  bases: number[];
}

/** Everything about "does the dictionary accept this entry?" that has to be looked up by spelling. */
export interface Recognition {
  fixed: Fixed;
  /** The pieces of hyphenated entries. */
  parts: Map<number, Part[]>;
}

/**
 * Prepares `coverageOf`. Has to be done again when the lexicon, the patterns or the decisions are
 * replaced. After a decision, give the result from before it as `previous`: as long as lexicon and
 * patterns are the same objects, all that depends only on them is taken over from there.
 */
export function indexRecognition(project: Project, lexicon: Lexicon, previous?: Recognition): Recognition {
  const { patterns, decisions } = project;
  const { casing, splitAtHyphen } = project.language;
  const old = previous?.fixed;
  const fresh = !old || old.lexicon !== lexicon || old.patterns !== patterns || old.casing !== casing || old.splitAtHyphen !== splitAtHyphen;
  const fixed = fresh ? indexFixed(lexicon, patterns, casing, splitAtHyphen) : old;

  const saidYes = (spelling: string): boolean => decisions.get(spelling)?.verdict === 'yes';
  /** The entry's own spelling, unless the yes was given to another one: then only that is in the dictionary. */
  const ownSpelling = (entry: WordEntry): string | undefined =>
    saidYes(entry.word) || !settlingSpellings(entry, casing).some(saidYes) ? entry.word : undefined;

  const parts = new Map<number, Part[]>();
  for (const [hyphenated, pieces] of fixed.pieces) {
    parts.set(hyphenated, pieces.map(({ spellings, entry, isForm, bases }) => {
      const own = entry >= 0 ? ownSpelling(lexicon.entries[entry]!) : undefined;
      return {
        id: own !== undefined && spellings.includes(own) ? entry : -1,
        listed: isForm || spellings.some((s) => s !== own && saidYes(s)),
        bases,
      };
    }));
  }
  return { fixed, parts };
}

function indexFixed(lexicon: Lexicon, patterns: readonly Pattern[], casing: Casing, splitAtHyphen: boolean): Fixed {
  const { entries } = lexicon;
  const forms = indexForms(patterns);
  const isForm = new Uint8Array(entries.length);
  const baseStart = new Uint32Array(entries.length + 1);
  const bases: number[] = [];
  if (patterns.some((p) => p.enabled)) {
    for (const entry of entries) {
      for (const spelling of settlingSpellings(entry, casing)) {
        for (const base of forms.basesOf(spelling)) {
          isForm[entry.id] = 1;
          const id = entryOf(lexicon, base, casing);
          if (id >= 0 && !bases.includes(id, baseStart[entry.id])) bases.push(id);
        }
      }
      baseStart[entry.id + 1] = bases.length;
    }
  }

  const pieces = new Map<number, Piece[]>();
  for (const entry of splitAtHyphen ? entries : []) {
    if (!entry.word.includes('-')) continue;
    const usual = usualSpelling(entry, casing);
    // Hunspell splits a word in full capitals only after making small letters of all but the first.
    const inCapitals = usual !== entry.key && usual === upperCase(entry.key, casing);
    const split = (inCapitals ? titleCase(entry.key, casing) : usual).split('-').filter((piece) => piece !== '');
    if (split.length === 0) continue;
    pieces.set(entry.id, split.map((piece) => {
      const spellings = passingSpellings(piece, casing);
      const made = spellings.flatMap((s) => forms.basesOf(s));
      return {
        spellings,
        entry: entryOf(lexicon, piece, casing),
        isForm: made.length > 0,
        bases: made.map((base) => entryOf(lexicon, base, casing)).filter((base) => base >= 0),
      };
    }));
  }
  return {
    lexicon,
    patterns,
    casing,
    splitAtHyphen,
    counts: Uint32Array.from(entries, (e) => e.count),
    isForm,
    baseStart,
    bases: Uint32Array.from(bases),
    pieces,
  };
}

const entryOf = (lexicon: Lexicon, word: string, casing: Casing): number => lexicon.byKey.get(wordKey(word, casing)) ?? -1;

/**
 * Works out how likely each entry is to be in a dictionary made from only a part of the text, 0 to 1.
 *
 * What the automatic rule accepts only has to be frequent enough in that part. For words a person
 * said yes to, "is it still there?" is not enough. People review frequent words first and rarely
 * finish, so a word seen once in the part and once outside it was looked at because it was seen
 * twice; in the part alone it would be one of the many rare words nobody got to. It therefore
 * counts only as much as words of that lower frequency really were looked at. When everything was
 * reviewed, that is fully.
 */
export function chancesFrom(
  recognition: Recognition,
  states: readonly WordState[],
  review: Pick<ReviewSettings, 'autoAccept' | 'autoMinCount' | 'includeOpen'>,
): (seen: Uint32Array) => Float64Array {
  const { parts } = recognition;
  const { baseStart, bases } = recognition.fixed;
  const attention = attentionByCount(recognition, states);

  const listed = (id: number, seen: number): number => {
    const state = states[id]!;
    if (seen === 0 || state === 'no' || state === 'later') return 0;
    if (review.includeOpen) return 1;
    if (state === 'open') return 0;
    if (state === 'auto' && seen >= review.autoMinCount) return 1;
    return attention(seen);
  };

  return (seen) => {
    const chance = new Float64Array(states.length);
    for (let id = 0; id < chance.length; id++) {
      chance[id] = listed(id, seen[id]!);
      // A form made by a pattern counts when the confirmed word behind it is in the text.
      for (let i = baseStart[id]!; i < baseStart[id + 1]!; i++) if (seen[bases[i]!]! > 0) chance[id] = 1;
    }
    for (const [id, pieces] of parts) {
      let all = 1;
      for (const piece of pieces) {
        if (!piece.bases.some((base) => seen[base]! > 0)) all *= piece.id >= 0 ? listed(piece.id, seen[piece.id]!) : 0;
      }
      if (states[id] !== 'no') chance[id] = Math.max(chance[id]!, all);
    }
    return chance;
  };
}

/** Below this many words a share says little. */
const ENOUGH_WORDS = 10;

/**
 * Share of the words seen `count` times that somebody decided. Words that need no decision, because
 * the automatic rule or a pattern has them already, are not counted.
 */
function attentionByCount(recognition: Recognition, states: readonly WordState[]): (count: number) => number {
  const { counts } = recognition.fixed;
  const { known: settled } = coverageOf(recognition, states);
  const levels = new Map<number, { decided: number; all: number }>();
  states.forEach((state, id) => {
    const decided = state === 'yes' || state === 'no';
    if (!decided && settled[id]) return;
    const level = levels.get(counts[id]!) ?? { decided: 0, all: 0 };
    levels.set(counts[id]!, level);
    level.all++;
    if (decided) level.decided++;
  });
  const ascending = [...levels].sort((a, b) => a[0] - b[0]);
  const answers = new Map<number, number>();
  return (count) => {
    let share = answers.get(count);
    if (share === undefined) {
      let decided = 0;
      let all = 0;
      // Few words share a high count exactly, so take in the next higher ones until there are enough.
      for (const [level, words] of ascending) {
        if (level < count) continue;
        decided += words.decided;
        all += words.all;
        if (all >= ENOUGH_WORDS) break;
      }
      share = all ? decided / all : 0;
      answers.set(count, share);
    }
    return share;
  };
}

export interface Coverage {
  /** Share of the running words in the project's own text that the dictionary accepts right now. Refused words are left out. */
  running: number;
  /** The same for different words. */
  distinct: number;
  /** By entry id: 1 when the dictionary accepts it. */
  known: Uint8Array;
}

/**
 * How much of the project's own text the dictionary covers right now. Quick enough to call after
 * every decision. This is progress, not quality: the words come from the very text they are counted
 * in, so for anything said about new text use `measure`.
 */
export function coverageOf(recognition: Recognition, states: readonly WordState[], includeOpen = false): Coverage {
  const { parts } = recognition;
  const { counts, isForm } = recognition.fixed;
  const accepted = (state: WordState | undefined): boolean => state === 'yes' || state === 'auto' || (includeOpen && state === 'open');
  const known = new Uint8Array(states.length);
  for (let id = 0; id < known.length; id++) if (isForm[id] || accepted(states[id])) known[id] = 1;
  for (const [id, pieces] of parts) {
    // A hyphenated word that was refused is forbidden outright, whatever its pieces are.
    if (states[id] !== 'no' && pieces.every((p) => p.listed || accepted(states[p.id]))) known[id] = 1;
  }
  let words = 0;
  let knownWords = 0;
  let distinct = 0;
  let knownDistinct = 0;
  for (let id = 0; id < known.length; id++) {
    if (states[id] === 'no') continue;
    words += counts[id]!;
    distinct++;
    if (known[id]) {
      knownWords += counts[id]!;
      knownDistinct++;
    }
  }
  return { running: words ? knownWords / words : 0, distinct: distinct ? knownDistinct / distinct : 0, known };
}
