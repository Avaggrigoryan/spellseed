import { applyOp, createProject, defaultLanguage, findCandidates, type Decision, type Project } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { correcting, deciding } from '../../web/src/screens/project/words/answers.ts';
import { applyAnswers, decisionFor, type Answer } from '../src/project/change.ts';
import { addMembers, teach } from '../src/project/endings.ts';
import { asWord, sentenceAround } from '../src/project/words.ts';
import { View } from '../src/project/view.ts';

const AT = '2026-03-01';
const project = (decisions: Decision[] = [], tag = 'cy'): Project => {
  const made = createProject(defaultLanguage(tag), {});
  for (const decision of decisions) made.decisions.set(decision.word, decision);
  return made;
};
const answer = (word: string, verdict: Answer['verdict'], fix?: string): Answer => ({ word, verdict, ...(fix === undefined ? {} : { fix }) });

describe('applyAnswers', () => {
  it('counts what is new, what was known and what is a change of mind', () => {
    const p = project([{ word: 'llyfr', verdict: 'yes', by: 'Mair', at: '2025-01-01' }, { word: 'ysgol', verdict: 'no' }, { word: 'coeden', verdict: 'later' }]);
    p.report = {} as Project['report'];
    expect(applyAnswers(p, [answer('llyfr', 'yes'), answer('ysgol', 'yes'), answer('coeden', 'no'), answer('dysgu', 'open')], { at: AT }))
      .toEqual({ yes: 1, no: 1, later: 0, open: 0, unchanged: 2, changedTheirMind: ['ysgol'] });
    // Who said yes first stays written down.
    expect(p.decisions.get('llyfr')).toEqual({ word: 'llyfr', verdict: 'yes', by: 'Mair', at: '2025-01-01' });
    expect(p.report).toBeUndefined();
  });

  it('keeps the report card when nothing changed', () => {
    const p = project([{ word: 'llyfr', verdict: 'yes' }]);
    p.report = {} as Project['report'];
    applyAnswers(p, [answer('llyfr', 'yes')], { at: AT });
    expect(p.report).toBeDefined();
  });

  it('takes an answer back, whatever capitals it was given with', () => {
    const p = project([{ word: 'Teh', verdict: 'yes' }]);
    expect(applyAnswers(p, [answer('teh', 'open')], { at: AT }).open).toBe(1);
    expect(p.decisions.size).toBe(0);
  });

  it('does not lose the mark that a word is never offered', () => {
    const p = project([{ word: 'llyfr', verdict: 'yes', noSuggest: true }]);
    expect(applyAnswers(p, [answer('llyfr', 'yes')], { at: AT }).unchanged).toBe(1);
    expect(decisionFor(p, 'Llyfr')?.noSuggest).toBe(true);
  });

  it('keeps a word when the same word with a capital is accepted as well', () => {
    for (const list of [['rose', 'Rose', 'WHO', 'who'], ['Rose', 'rose', 'who', 'WHO']]) {
      const p = project();
      const { yes, unchanged } = applyAnswers(p, list.map((word) => answer(word, 'yes')), { at: AT });
      expect([...p.decisions.keys()].sort()).toEqual(['rose', 'who']);
      expect(yes + unchanged).toBe(4);
    }
    const p = project([{ word: 'rose', verdict: 'yes' }]);
    expect(applyAnswers(p, [answer('Rose', 'yes')], { at: AT })).toMatchObject({ yes: 0, unchanged: 1 });
    // A correction says that only the one spelling is right.
    applyAnswers(p, [answer('rose', 'no', 'Rose')], { at: AT });
    expect([...p.decisions.keys()]).toEqual(['Rose']);
  });

  it('puts a word with capitals inside in the place of its form from the start of a sentence', () => {
    const p = project([{ word: 'IsiZulu', verdict: 'no' }], 'zu');
    expect(applyAnswers(p, [answer('isiZulu', 'yes')], { at: AT }).changedTheirMind).toEqual(['isiZulu']);
    expect([...p.decisions.keys()]).toEqual(['isiZulu']);
  });

  it.each([
    ['a plain yes', [], answer('Llyfr', 'yes')],
    ['a no after a yes with a capital', [{ word: 'Teh', verdict: 'yes' }], answer('teh', 'no')],
    ['a correction', [], answer('teh', 'no', 'the')],
    ['a correction to a word that somebody accepted', [{ word: 'the', verdict: 'yes', by: 'Mair' }], answer('teh', 'no', 'the')],
    ['a correction to a word that somebody refused', [{ word: 'the', verdict: 'no' }], answer('teh', 'no', 'the')],
    ['a correction of capitals', [{ word: 'cymru', verdict: 'later' }], answer('cymru', 'no', 'Cymru')],
  ] as [string, Decision[], Answer][])('records the same as the app: %s', (_, before, given) => {
    const [ours, theirs] = [project(before), project(before)];
    applyAnswers(ours, [given], { at: AT });
    const changes = given.fix === undefined
      ? deciding(theirs, [{ word: given.word, verdict: given.verdict as Decision['verdict'], at: AT }])
      : correcting(theirs, given.word, given.fix, { at: AT });
    for (const [word, decision] of changes) decision === null ? theirs.decisions.delete(word) : theirs.decisions.set(word, decision);
    expect(new Map([...ours.decisions].sort())).toEqual(new Map([...theirs.decisions].sort()));
  });
});

describe('teach', () => {
  it('adds forms to what was taught before, and does not take them for granted elsewhere', () => {
    const p = project();
    const { pattern } = teach(p, 'ev', ['evler', 'evde']);
    addMembers(p, pattern, { chosen: [], bulk: ['göl'], refused: ['kitap'] });
    const again = teach(p, 'ev', ['evler', 'evden']);
    expect(again.isNew).toBe(false);
    expect(p.patterns).toHaveLength(1);
    expect(p.patterns[0]!.ops.map((op) => applyOp('ev', op))).toEqual(['evler', 'evde', 'evden']);
    expect(p.patterns[0]!.members.map(({ word, verdict, except }) => [word, verdict, except])).toEqual([['ev', 'yes', []], ['göl', 'yes', [2]], ['kitap', 'no', []]]);
  });

  it('keeps forms that no rule makes', () => {
    const { irregular } = teach(project(), 'go', ['goes', 'went']);
    expect(irregular).toEqual(['went']);
  });

  it('moves a word that was accepted before out when it is refused', () => {
    const p = project();
    const { pattern } = teach(p, 'ev', ['evler']);
    const next = addMembers(p, pattern, { chosen: [], bulk: ['et'], refused: [] });
    expect(addMembers(p, next, { chosen: [], bulk: [], refused: ['et'] }).members.map(({ word, verdict }) => [word, verdict])).toEqual([['ev', 'yes'], ['et', 'no']]);
  });

  it('does not offer refused words again', () => {
    const p = project();
    p.sources = [{ id: 'a', title: 'a', shareText: true, sha256: '', words: 0, text: 'ev evler göl göller kol koller. ev evler göl göller kol koller.' }];
    const { pattern } = teach(p, 'ev', ['evler']);
    const words = () => findCandidates(p.patterns[0]!, new View(p).lexicon, { casing: 'default' }).map(({ word }) => word);
    expect(words()).toContain('kol');
    addMembers(p, pattern, { chosen: [], bulk: [], refused: ['kol'] });
    expect(words()).not.toContain('kol');
  });
});

describe('asWord', () => {
  it('takes exactly one word', () => {
    const { language } = project();
    expect(asWord(' llyfr ', language)).toBe('llyfr');
    for (const other of ['', 'dau air', 'llyfr!', '123', 'www.example.org']) expect(asWord(other, language)).toBeNull();
  });
});

describe('sentenceAround', () => {
  const at = (text: string, word: string) => {
    const start = text.indexOf(word);
    const { before, word: found, after } = sentenceAround(text, start, start + word.length);
    return `${before}[${found}]${after}`;
  };

  it('finds the sentence in several scripts', () => {
    expect(at('One. "Two three!" Four.', 'three')).toBe('"Two [three]!"');
    expect(at('Մեկ։ Երկու երեք։ Չորս։', 'երեք')).toBe('Երկու [երեք]։');
    expect(at('بیر. ایکی اوچ؟ دؤرد.', 'اوچ')).toBe('ایکی [اوچ]؟');
    expect(at('first line\nsecond line\nthird', 'second')).toBe('[second] line');
    expect(at('word', 'word')).toBe('[word]');
  });

  it('shortens long ones between words', () => {
    const many = Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ');
    const shown = at(`${many} here ${many}`, 'here');
    expect(shown.length).toBeLessThan(200);
    expect(shown).toMatch(/^… w\d+ .* \[here\] w0 .* w\d+ …$/);
  });
});
