import type { Lexicon } from '../types.ts';

const FOLDS = 5;
/** A source counts as a source of its own only with at least this share of the words. */
const MIN_SOURCE_SHARE = 0.02;

/** Half-open range into Lexicon.tokens. */
export interface Passage {
  start: number;
  end: number;
}

export interface FoldPlan {
  heldOut: 'sources' | 'passages';
  /** Every token is in exactly one fold. */
  folds: Passage[][];
}

/**
 * Deals the text out into folds. Whole sources are the honest way: a new text has its own topic and
 * its own names, and so does a source that is held out. Passages of the same source share them, so
 * holding out passages flatters the result; it is used only when there are too few sources.
 */
export function planFolds(lexicon: Lexicon): FoldPlan {
  const total = lexicon.tokens.length;
  const sizes = new Map<number, number>();
  for (const { source, start, end } of lexicon.blocks) sizes.set(source, (sizes.get(source) ?? 0) + end - start);
  const substantial = [...sizes.values()].filter((size) => size >= total * MIN_SOURCE_SHARE).length;

  if (substantial >= FOLDS) {
    const folds: Passage[][] = Array.from({ length: FOLDS }, () => []);
    const load = new Array<number>(FOLDS).fill(0);
    const foldOf = new Map<number, number>();
    // Largest first, each to the emptiest fold, keeps the folds about equally big.
    for (const [source, size] of [...sizes].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
      const fold = load.indexOf(Math.min(...load));
      foldOf.set(source, fold);
      load[fold]! += size;
    }
    for (const { source, start, end } of lexicon.blocks) folds[foldOf.get(source)!]!.push({ start, end });
    return { heldOut: 'sources', folds };
  }

  const passages: Passage[] = lexicon.blocks.length >= FOLDS ? lexicon.blocks : equalParts(total);
  const folds: Passage[][] = Array.from({ length: Math.min(FOLDS, passages.length) }, () => []);
  passages.forEach(({ start, end }, i) => folds[i % FOLDS]!.push({ start, end }));
  return { heldOut: 'passages', folds };
}

/** A text of a page or two has too few blocks to deal out, so it is cut again. */
function equalParts(total: number): Passage[] {
  const parts = Math.min(FOLDS, total);
  return Array.from({ length: parts }, (_, i) => ({
    start: Math.floor((i * total) / parts),
    end: Math.floor(((i + 1) * total) / parts),
  }));
}
