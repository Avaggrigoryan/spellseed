import { describe, expect, test } from 'vitest';
import { reviewQueue, similarDecisions } from '../../src/review/index.ts';
import type { Lexicon, Suspicion, SuspicionReason, WordState } from '../../src/types.ts';
import { lexicon } from './helpers.ts';

describe('reviewQueue', () => {
  const lex = lexicon(['c c c a a b b d e e e e f']);
  const score: Record<string, number> = { a: 0.6, b: 0.1, d: 0.6, f: 0.9 };
  const state: Record<string, WordState> = { e: 'auto', f: 'later' };
  const suspicions = lex.entries.map((e) => ({ score: score[e.key] ?? 0, reasons: [] }));
  const states = lex.entries.map((e) => state[e.key] ?? 'open');
  const named = (ids: number[]) => ids.map((id) => lex.entries[id]!.word).join('');

  test('asks first what changes the most text, likelier words first among equals', () => {
    expect(named(reviewQueue(lex, suspicions, states))).toBe('cbadf');
    expect(named(reviewQueue(lex, suspicions, states, 'useful'))).toBe('cbadf');
  });

  test('most suspicious first', () => {
    expect(named(reviewQueue(lex, suspicions, states, 'suspicious'))).toBe('adbcf');
  });

  test('by code point', () => {
    expect(named(reviewQueue(lex, suspicions, states, 'alphabet'))).toBe('abcdf');
  });

  test('leaves out words that a pattern already covers', () => {
    const known = lex.entries.map((e) => (e.key === 'c' ? 1 : 0));
    expect(named(reviewQueue(lex, suspicions, states, 'useful', known))).toBe('badf');
  });
});

describe('similarDecisions', () => {
  const odd = (letters: string): SuspicionReason => ({ kind: 'odd-letters', letters });
  const setUp = (lex: Lexicon, reasons: Record<string, SuspicionReason[]>, scores: Record<string, number> = {}) => {
    const suspicions: Suspicion[] = lex.entries.map((e) => ({ score: scores[e.key] ?? 0.1, reasons: reasons[e.key] ?? [] }));
    const id = (key: string) => lex.byKey.get(key)!;
    return (word: string, states: Record<string, WordState> = {}, limit?: number) => {
      const found = similarDecisions(lex, suspicions, lex.entries.map((e) => states[e.key] ?? 'open'), id(word), limit);
      return found && { letters: found.letters, words: found.ids.map((i) => lex.entries[i]!.word) };
    };
  };

  test('offers undecided words with the same odd letters, most suspicious first', () => {
    const similar = setUp(lexicon(['aqa beqe ciqi doqo uqu normal']), { aqa: [odd('q')] }, { ciqi: 0.9, beqe: 0.5 });
    expect(similar('aqa', { doqo: 'yes', uqu: 'auto' })).toEqual({ letters: 'q', words: ['ciqi', 'beqe', 'uqu'] });
    expect(similar('aqa', {}, 1)).toEqual({ letters: 'q', words: ['ciqi'] });
  });

  test('has nothing to offer when the word was not odd or stands alone', () => {
    const similar = setUp(lexicon(['aqa normal']), { aqa: [odd('q')], normal: [{ kind: 'seen-once' }] });
    expect(similar('aqa')).toBeNull();
    expect(similar('normal')).toBeNull();
  });

  test('ordinary letters in an odd place do not carry over', () => {
    const many = Array.from({ length: 60 }, (_, i) => `${'ptkmns'[i % 6]}amba${'aeioulrgdz'[Math.floor(i / 6)]}`);
    expect(setUp(lexicon([[...many, 'gomb']]), { gomb: [odd('mb')] })('gomb')).toBeNull();
  });

  test('a letter with another accent is another letter', () => {
    const similar = setUp(lexicon(['ɛla mɛl kɛ\u0301l']), { ɛla: [odd('ɛ')] });
    expect(similar('ɛla')).toEqual({ letters: 'ɛ', words: ['mɛl'] });
  });
});
