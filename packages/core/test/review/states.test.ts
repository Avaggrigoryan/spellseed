import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { includedWords, putDecision, wordState, wordStates } from '../../src/review/index.ts';
import type { Decision, Lexicon, Project, Suspicion, Verdict } from '../../src/types.ts';
import { compareWords } from '../../src/util.ts';
import { decide, lexicon, project } from './helpers.ts';

const scores = (lex: Lexicon, odd: Record<string, number> = {}): Suspicion[] =>
  lex.entries.map((e) => ({ score: odd[e.key] ?? 0, reasons: [] }));

/** The states as { key: state }. */
function states(p: Project, lex: Lexicon, odd: Record<string, number> = {}) {
  const all = wordStates(p, lex, scores(lex, odd));
  return Object.fromEntries(lex.entries.map((e) => [e.key, all[e.id]]));
}

const words = (p: Project, lex: Lexicon) => includedWords(p, lex, wordStates(p, lex, scores(lex))).map((w) => w.word);

describe('the automatic rule', () => {
  const lex = lexicon(['often often often odd odd odd twice twice once']);

  test('accepts what is frequent and not suspicious', () => {
    const p = project({ review: { autoMinCount: 3, autoMaxSuspicion: 0.4 } });
    expect(states(p, lex, { odd: 0.41 })).toEqual({ often: 'auto', odd: 'open', twice: 'open', once: 'open' });
    expect(states(p, lex, { odd: 0.4 })).toMatchObject({ odd: 'auto' });
  });

  test('can be turned off', () => {
    expect(states(project({ review: { autoAccept: false } }), lex)).toMatchObject({ often: 'open' });
  });

  test('never overrules a decision', () => {
    const p = project({ decisions: [...decide('no', 'often'), ...decide('later', 'odd'), ...decide('yes', 'once')] });
    expect(states(p, lex)).toEqual({ often: 'no', odd: 'later', twice: 'open', once: 'yes' });
  });
});

describe('decisions and capitals', () => {
  test('yes to a name covers the entry while the text mostly writes it that way', () => {
    const p = project({ decisions: decide('yes', 'Paris'), review: { autoAccept: false } });
    const mostlyName = lexicon(['in Paris in Paris in Paris in paris']);
    expect(states(p, mostlyName)).toMatchObject({ paris: 'yes' });
    expect(words(p, mostlyName)).toEqual(['Paris']);

    const mostlyWord = lexicon(['in paris in paris in paris in Paris']);
    expect(states(p, mostlyWord)).toMatchObject({ paris: 'open' });
    expect(words(p, mostlyWord)).toEqual(['Paris']);
  });

  test('correcting the guessed lower case: no to "leyla", yes to "Leyla"', () => {
    const lex = lexicon(['Leyla geldi . Leyla gitti']);
    expect(lex.entries[0]!.word).toBe('leyla');
    const p = project({ decisions: [...decide('no', 'leyla'), ...decide('yes', 'Leyla')] });
    expect(states(p, lex)).toMatchObject({ leyla: 'yes' });
    expect(words(p, lex)).toEqual(['Leyla']);
  });

  test('yes to a name with capitals inside covers headlines, and keeps their small letters out', () => {
    const p = project({ decisions: decide('yes', 'McDonald') });
    const lex = lexicon(['MCDONALD MCDONALD MCDONALD']);
    expect(states(p, lex)).toEqual({ mcdonald: 'yes' });
    expect(words(p, lex)).toEqual(['McDonald']);
  });

  test('a refused word does not come back in when more text shows its small first letter', () => {
    const lex = lexicon(['IsiZulu sihle . IsiZulu isiZulu']);
    expect(lex.entries[0]!.word).toBe('isiZulu');
    expect(states(project({ decisions: decide('no', 'IsiZulu') }), lex)).toMatchObject({ isizulu: 'no' });
  });

  test('a refused word does not come back in through a lower-case twin', () => {
    const p = project({ decisions: decide('no', 'Teh') });
    expect(states(p, lexicon(['teh teh teh teh']))).toEqual({ teh: 'no' });
  });

  test('Turkish: İ belongs to i, and I to ı', () => {
    const lex = lexicon(['orada İzmir orada IRAK orada ılık ılık'], 'turkic');
    const p = project({ language: { casing: 'turkic' }, review: { autoAccept: false }, decisions: decide('yes', 'İzmir', 'Irak') });
    expect(states(p, lex)).toMatchObject({ izmir: 'yes', ırak: 'yes', ılık: 'open' });
    expect(words(p, lex)).toEqual(['Irak', 'İzmir']);
  });

  test('scripts without capitals', () => {
    const p = project({ language: { casing: 'none', direction: 'rtl' }, decisions: decide('yes', 'كتاب') });
    expect(states(p, lexicon(['كتاب كتب'], 'none'))).toEqual({ كتاب: 'yes', كتب: 'open' });
  });
});

describe('includedWords', () => {
  test('is sorted by code point and keeps words that occur in no text', () => {
    const p = project({ decisions: decide('yes', '𞤀𞤣', 'ﬠד', 'zebra', 'Äpfel', 'apple') });
    expect(words(p, lexicon(['some text']))).toEqual(['apple', 'zebra', 'Äpfel', 'ﬠד', '𞤀𞤣']);
  });

  test('passes on "accept but never suggest"', () => {
    const p = project({ decisions: [{ word: 'damn', verdict: 'yes', noSuggest: true }, ...decide('yes', 'dam')] });
    const lex = lexicon(['damn dam']);
    expect(includedWords(p, lex, wordStates(p, lex, scores(lex)))).toEqual([
      { word: 'dam', noSuggest: false },
      { word: 'damn', noSuggest: true },
    ]);
  });

  test('open words go in only when the project says so, postponed ones never', () => {
    const lex = lexicon(['a b c c c']);
    const decisions = decide('later', 'b');
    expect(words(project({ decisions }), lex)).toEqual(['c']);
    expect(words(project({ decisions, review: { includeOpen: true } }), lex)).toEqual(['a', 'c']);
  });

  test('trusts the states it is given', () => {
    const lex = lexicon(['a b c']);
    expect(includedWords(project(), lex, ['yes', 'open', 'auto']).map((w) => w.word)).toEqual(['a', 'c']);
  });
});

test('states can be updated one word at a time', async () => {
  const spelling = fc.constantFrom('su', 'Su', 'SU', 'ev', 'Ev', 'ızgara', 'Izgara', 'IZGARA', 'iPhone');
  const verdict = fc.constantFrom<Verdict>('yes', 'no', 'later');
  await fc.assert(
    fc.property(fc.array(spelling, { minLength: 1, maxLength: 30 }), fc.array(fc.record({ word: spelling, verdict }), { maxLength: 8 }), (text, decided) => {
      const lex = lexicon([text], 'turkic');
      const p = project({ language: { casing: 'turkic' } });
      const suspicions = scores(lex);
      let current = wordStates(p, lex, suspicions);
      for (const decision of decided as Decision[]) {
        putDecision(p, decision);
        const id = lex.byKey.get(decision.word.toLocaleLowerCase('tr'));
        if (id !== undefined) current = current.with(id, wordState(p, lex, suspicions, id));
        expect(current).toEqual(wordStates(p, lex, suspicions));
      }
      const included = includedWords(p, lex, current).map((w) => w.word);
      expect(included).toEqual([...new Set(included)].sort(compareWords));
      for (const d of p.decisions.values()) if (d.verdict === 'yes') expect(included).toContain(d.word);
    }),
  );
});
