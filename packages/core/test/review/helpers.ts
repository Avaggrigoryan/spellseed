/**
 * Small stand-ins for the real text pipeline, so that these tests fail only when review or
 * measuring is wrong. Words are separated by spaces; "." ends a sentence.
 */
import type { Block, Decision, LanguageSettings, Lexicon, Project, ReviewSettings, Verdict, WordEntry } from '../../src/types.ts';
import { lowerCase, seededRandom, titleCase, upperCase, type Casing } from '../../src/util.ts';

export function language(over: Partial<LanguageSettings> = {}): LanguageSettings {
  return {
    tag: 'qaa',
    name: 'Test',
    direction: 'ltr',
    wordChars: "'-",
    edgeChars: '',
    ignoreChars: '',
    apostrophe: null,
    casing: 'default',
    splitAtHyphen: true,
    ...over,
  };
}

export function project(over: { language?: Partial<LanguageSettings>; review?: Partial<ReviewSettings>; decisions?: Decision[]; patterns?: Project['patterns'] } = {}): Project {
  return {
    format: 'spellseed-project',
    version: '1.0',
    language: language(over.language),
    info: { title: 'Test', description: '', authors: [], licence: 'CC0-1.0', version: '1.0.0' },
    clean: { dedupeLines: false, fixMixedScripts: false, replacements: [], excludedLines: [] },
    review: { autoAccept: true, autoMinCount: 3, autoMaxSuspicion: 0.4, includeOpen: false, ...over.review },
    sources: [],
    decisions: new Map((over.decisions ?? []).map((d) => [d.word, d])),
    patterns: over.patterns ?? [],
  };
}

export const decide = (verdict: Verdict, ...words: string[]): Decision[] => words.map((word) => ({ word, verdict }));

/** One lexicon from several sources, following "Casing" in docs/ARCHITECTURE.md. */
export function lexicon(sources: (string | string[])[], casing: Casing = 'default', blockSize = 500): Lexicon {
  const entries: WordEntry[] = [];
  const byKey = new Map<string, number>();
  const mixedForms = new Map<number, string>();
  const tokens: number[] = [];
  const blocks: Block[] = [];
  const sizes: number[] = [];
  sources.forEach((given, source) => {
    const begin = tokens.length;
    let sentenceStart = true;
    for (const word of typeof given === 'string' ? given.split(/\s+/).filter(Boolean) : given) {
      if (word === '.') {
        sentenceStart = true;
        continue;
      }
      const key = lowerCase(word, casing);
      let id = byKey.get(key);
      if (id === undefined) {
        id = entries.length;
        byKey.set(key, id);
        entries.push({ id, word: key, key, count: 0, lower: 0, title: 0, upper: 0, mixed: 0, titleMid: 0, caseGuess: false, sources: [], samples: [] });
      }
      const entry = entries[id]!;
      entry.count++;
      if (!entry.sources.includes(source)) entry.sources.push(source);
      if (word === key) entry.lower++;
      else if (word === titleCase(key, casing)) {
        entry.title++;
        if (!sentenceStart) entry.titleMid++;
      } else if (word === upperCase(key, casing)) entry.upper++;
      else {
        entry.mixed++;
        mixedForms.set(id, word);
      }
      tokens.push(id);
      sentenceStart = false;
    }
    sizes.push(tokens.length - begin);
    for (let start = begin; start < tokens.length; start += blockSize) {
      blocks.push({ source, start, end: Math.min(start + blockSize, tokens.length) });
    }
  });
  for (const entry of entries) {
    const { lower, title, titleMid, mixed } = entry;
    if (mixed > (lower > 0 ? lower + title : titleMid)) entry.word = mixedForms.get(entry.id)!;
    else if (lower > 0) continue;
    else if (titleMid > 0) entry.word = titleCase(entry.key, casing);
    else entry.caseGuess = true;
  }
  return {
    entries,
    byKey,
    tokens: Uint32Array.from(tokens),
    blocks,
    sources: sizes.map((size, i) => ({ id: `s${i}`, title: `Source ${i}`, text: '', tokens: size })),
    totalTokens: tokens.length,
  };
}

/** Optimal string alignment distance by the textbook table: the independent judge of "one edit". */
export function distance(a: readonly string[], b: readonly string[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/**
 * Misspells about one in `oneIn` words of four letters or more, with letters as frequent as in the
 * text. Returns the new text and the misspellings, leaving out those that happen to be other words.
 */
export function plantMistakes(words: readonly string[], oneIn: number, casing: Casing, seed: number): { words: string[]; mistakes: Set<string> } {
  const random = seededRandom(seed);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const real = new Set(words.map((w) => lowerCase(w, casing)));
  const letters = words.flatMap((w) => [...lowerCase(w, casing)]);
  const mistakes = new Set<string>();
  const out = words.map((word) => {
    const right = [...lowerCase(word, casing)];
    if (right.length < 4 || random() * oneIn >= 1) return word;
    const at = Math.floor(random() * right.length);
    const wrong = pick([
      () => [...right.slice(0, at), ...right.slice(at + 1)],
      () => [...right.slice(0, at), pick(letters), ...right.slice(at)],
      () => right.with(at, pick(letters)),
      () => [...right.slice(0, at), ...right.slice(at, at + 2).reverse(), ...right.slice(at + 2)],
    ])().join('');
    if (real.has(wrong)) return word;
    mistakes.add(wrong);
    return word === right.join('') ? wrong : titleCase(wrong, casing);
  });
  return { words: out, mistakes };
}

/**
 * Average precision of a ranking: the mean, over all mistakes, of the share of mistakes among the
 * words ranked at least as high. Tied words count as if in random order, so that a coarse score
 * cannot profit from a lucky order. 1 is perfect; a random order scores the share of mistakes.
 */
export function averagePrecision(scores: readonly number[], isMistake: readonly boolean[]): number {
  const total = isMistake.filter(Boolean).length;
  const order = scores.map((_, i) => i).sort((a, b) => scores[b]! - scores[a]!);
  let found = 0;
  let sum = 0;
  for (let i = 0; i < order.length; ) {
    let end = i;
    let here = 0;
    while (end < order.length && scores[order[end]!] === scores[order[i]!]) if (isMistake[order[end++]!]) here++;
    for (let k = 1; k <= end - i; k++) sum += (here / (end - i)) * ((found + (here * k) / (end - i)) / (i + k));
    found += here;
    i = end;
  }
  return sum / total;
}
