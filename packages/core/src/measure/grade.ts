import type { Grade, ReportCard } from '../types.ts';

/** Fewer running words than this say too little about a dictionary. */
export const ENOUGH_TEXT = 5000;

/** The grade that belongs to a report card. Limits are explained in spec/report-card.md. */
export function gradeOf(card: Pick<ReportCard, 'textWords' | 'running' | 'typosCaught'>): Grade {
  const recognised = card.running.value;
  if (card.textWords < ENOUGH_TEXT) return 'not-enough-text';
  if (recognised >= 0.97 && card.typosCaught >= 0.9) return 'strong';
  if (recognised >= 0.9 && card.typosCaught >= 0.85) return 'usable';
  return 'draft';
}
