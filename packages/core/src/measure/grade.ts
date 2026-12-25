import type { Grade, ReportCard } from '../types.ts';

/** Fewer running words than this say too little about a dictionary. */
export const ENOUGH_TEXT = 5000;

/** Shares that decide about a grade, and 1. "90 of 100" has to mean that the 90 were reached. */
const LIMITS = new Set([85, 90, 97, 100]);

/** "94" for "94 of 100". Rounded, but never up to a limit that was missed: 0.8996 beside "fewer than 90 is a draft" is 89. */
export function inHundred(share: number): number {
  const rounded = Math.round(share * 100);
  return LIMITS.has(rounded) && share < rounded / 100 ? rounded - 1 : rounded;
}

/** The grade that belongs to a report card. Limits are explained in spec/report-card.md. */
export function gradeOf(card: Pick<ReportCard, 'textWords' | 'running' | 'typosCaught'>): Grade {
  const recognised = card.running.value;
  if (card.textWords < ENOUGH_TEXT) return 'not-enough-text';
  if (recognised >= 0.97 && card.typosCaught >= 0.9) return 'strong';
  if (recognised >= 0.9 && card.typosCaught >= 0.85) return 'usable';
  return 'draft';
}
