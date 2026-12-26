import {
  applyOp, buildLexicon, createProject, defaultLanguage, findCandidates, newSource, settlingFor, type Decision, type Project,
} from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { correcting, deciding } from '../../web/src/screens/project/words/answers.ts';
import { applyAnswers, decisionFor, type Answer } from '../src/project/change.ts';
import { addMembers, teach } from '../src/project/endings.ts';
import { readSheet, writeSheet, type SheetRow } from '../src/project/sheet.ts';
import { asWord, sentenceAround } from '../src/project/words.ts';
import { View } from '../src/project/view.ts';

const AT = '2026-03-01';
const project = (decisions: Decision[] = [], tag = 'cy', text = ''): Project => {
  const made = createProject(defaultLanguage(tag), {});
  for (const decision of decisions) made.decisions.set(decision.word, decision);
  if (text) made.sources = [newSource({ title: 'a', text }, made.language)];
  return made;
};
/** The texts of people who write names without a capital. */
const SMALL = 'aeth hi i bangor a bangor. Bangor yw hi.';
const sheetRow = (word: string, given: string, note: string): SheetRow => ({ word, count: 1, why: '', sentence: '', answer: given, correction: '', note });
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
    for (const verdict of ['no', 'later'] as const) {
      const p = project([{ word: 'Teh', verdict }]);
      expect(applyAnswers(p, [answer('teh', 'open')], { at: AT }).open).toBe(1);
      expect(p.decisions.size).toBe(0);
    }
    const p = project([{ word: 'Teh', verdict: 'yes' }], 'cy', 'a Teh a Teh a teh');
    expect(applyAnswers(p, [answer('teh', 'open')], { at: AT }).open).toBe(1);
    expect(p.decisions.size).toBe(0);
  });

  it('knows a yes to a name from one to the word in small letters', () => {
    const name: Decision = { word: 'Bangor', verdict: 'yes', by: 'Mair', at: '2025-01-01' };
    const p = project([name], 'cy', SMALL);
    expect(decisionFor(p, 'bangor', buildLexicon(p))).toBeUndefined();
    expect(applyAnswers(p, [answer('bangor', 'open')], { at: AT })).toMatchObject({ open: 0, unchanged: 1 });
    expect(applyAnswers(p, [answer('bangor', 'no')], { at: AT })).toMatchObject({ no: 1, changedTheirMind: [] });
    expect([...p.decisions.values()]).toEqual([name, { word: 'bangor', verdict: 'no', at: AT }]);
    // What it should be is there already, with the name of whoever said so.
    expect(applyAnswers(p, [answer('bangor', 'no', 'Bangor')], { at: AT })).toMatchObject({ yes: 0, no: 1, unchanged: 1, changedTheirMind: [] });
    expect([...p.decisions.values()]).toEqual([name, { word: 'bangor', verdict: 'no', fix: 'Bangor', at: AT }]);
  });

  it('does not take a correction of capitals for a change of mind', () => {
    const p = project([{ word: 'bangor', verdict: 'no' }], 'cy', SMALL);
    expect(applyAnswers(p, [answer('bangor', 'no', 'Bangor')], { at: AT })).toMatchObject({ yes: 1, no: 1, changedTheirMind: [] });
    expect([...p.decisions.keys()].sort()).toEqual(['Bangor', 'bangor']);
  });

  it('hears nothing new in a no or a later that was said about other capitals', () => {
    const before: Decision[] = [{ word: 'Teh', verdict: 'no', fix: 'the', by: 'Mair' }, { word: 'the', verdict: 'yes' }, { word: 'Ysgol', verdict: 'later' }];
    const p = project(before);
    expect(applyAnswers(p, [answer('teh', 'no', 'the'), answer('ysgol', 'later')], { at: AT })).toMatchObject({ yes: 0, no: 0, later: 0, unchanged: 3 });
    expect([...p.decisions.values()]).toEqual(before);
  });

  it('leaves a correction and a note alone when an answer says nothing about them', () => {
    const before: Decision[] = [
      { word: 'teh', verdict: 'no', fix: 'the', by: 'Mair', at: '2025-01-01', note: 'in the letters of 1950' },
      { word: 'the', verdict: 'yes', by: 'Mair', at: '2025-01-01', note: 'Mair is sure' },
    ];
    const p = project(before);
    p.report = {} as Project['report'];
    expect(applyAnswers(p, [answer('teh', 'no'), answer('the', 'yes'), answer('teh', 'no', 'the')], { at: AT })).toMatchObject({ yes: 0, no: 0, unchanged: 4 });
    expect([...p.decisions.values()]).toEqual(before);
    expect(p.report).toBeDefined();
    // Another note does not take the correction away.
    applyAnswers(p, [{ word: 'teh', verdict: 'no', note: 'often' }], { at: AT });
    expect(p.decisions.get('teh')).toEqual({ word: 'teh', verdict: 'no', fix: 'the', at: AT, note: 'often' });
    // Somebody has emptied the cells for them.
    applyAnswers(p, (['teh', 'the'] as const).map((word) => ({ word, verdict: word === 'the' ? 'yes' : 'no', fix: null, note: null })), { at: AT });
    expect([...p.decisions.values()]).toEqual([{ word: 'teh', verdict: 'no', at: AT }, { word: 'the', verdict: 'yes', at: AT }]);
  });

  it('knows a note that a table could only have in one line', () => {
    const before: Decision[] = [{ word: 'teh', verdict: 'no', by: 'Mair', note: ' in the letters\n\tof 1950 e\u0301te\u0301 ' }];
    const p = project(before);
    const [line] = readSheet(Buffer.from(writeSheet([sheetRow('teh', 'no', before[0]!.note!)], 'csv', true)), 'words.csv', p.language).answers;
    expect(line!.note).toBe('in the letters of 1950 été');
    expect(applyAnswers(p, [line!], { at: AT, by: 'Rhys' })).toMatchObject({ no: 0, unchanged: 1 });
    expect([...p.decisions.values()]).toEqual(before);
    expect(applyAnswers(p, [{ ...line!, note: 'in the letters of 1951' }], { at: AT })).toMatchObject({ no: 1, unchanged: 0 });
  });

  it('hears nothing new about the right word in a correction that is there already', () => {
    for (const verdict of ['no', 'later'] as const) {
      const before: Decision[] = [{ word: 'teh', verdict: 'no', fix: 'the' }, { word: 'the', verdict }];
      const p = project(before);
      expect(applyAnswers(p, [answer('teh', 'no', 'the')], { at: AT })).toMatchObject({ yes: 0, no: 0, unchanged: 2, changedTheirMind: [] });
      expect([...p.decisions.values()]).toEqual(before);
      // Nor when there is something new about the wrong one.
      expect(applyAnswers(p, [{ ...answer('teh', 'no', 'the'), note: 'often' }], { at: AT })).toMatchObject({ yes: 0, no: 1, unchanged: 1, changedTheirMind: [] });
      expect([...p.decisions.values()]).toEqual([before[1], { ...before[0], note: 'often', at: AT }]);
      // A correction to another word is news about that one.
      expect(applyAnswers(p, [answer('teh', 'no', 'tea')], { at: AT })).toMatchObject({ yes: 1, no: 1, unchanged: 0 });
    }
  });

  it('does not lose the mark that a word is never offered', () => {
    const p = project([{ word: 'llyfr', verdict: 'yes', noSuggest: true }]);
    expect(applyAnswers(p, [answer('llyfr', 'yes')], { at: AT }).unchanged).toBe(1);
    expect(decisionFor(p, 'Llyfr', buildLexicon(p))?.noSuggest).toBe(true);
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
    expect([...p.decisions.values()].map(({ word, verdict }) => [word, verdict])).toEqual([['rose', 'no'], ['Rose', 'yes']]);
    applyAnswers(p, [answer('Rose', 'no', 'rose')], { at: AT });
    expect([...p.decisions.values()].map(({ word, verdict }) => [word, verdict])).toEqual([['rose', 'yes']]);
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
    ['a correction to a word with a note', [{ word: 'the', verdict: 'yes', by: 'Mair', note: 'sure' }], answer('teh', 'no', 'the')],
    ['a no to a word with capitals inside', [{ word: 'whatsApp', verdict: 'yes' }], answer('WhatsApp', 'no')],
    ['a correction that capitals inside pass with', [{ word: 'IsiZulu', verdict: 'later' }], answer('IsiZulu', 'no', 'isiZulu')],
    ['a correction of capitals', [{ word: 'bangor', verdict: 'later' }], answer('bangor', 'no', 'Bangor')],
    ['a correction to a name that is in', [{ word: 'Bangor', verdict: 'yes', by: 'Mair' }], answer('bangor', 'no', 'Bangor')],
    ['a correction that keeps nothing out', [], answer('Aeth', 'no', 'aeth')],
    ['a no to the small letters of a name', [{ word: 'Bangor', verdict: 'yes', by: 'Mair' }], answer('bangor', 'no')],
    ['a yes to the small letters of a name', [{ word: 'Bangor', verdict: 'yes', by: 'Mair' }], answer('bangor', 'yes')],
    ['a no to a name', [{ word: 'Bangor', verdict: 'yes' }, { word: 'bangor', verdict: 'no' }], answer('Bangor', 'no')],
  ] as [string, Decision[], Answer][])('records the same as the app: %s', (_, before, given) => {
    const [ours, theirs] = [project(before, 'cy', SMALL), project(before, 'cy', SMALL)];
    applyAnswers(ours, [given], { at: AT });
    const { word, verdict, fix } = given;
    const asked = { word, settling: settlingFor(word, buildLexicon(theirs), 'default') };
    const changes = !fix
      ? deciding(theirs, [asked], { verdict: verdict as Decision['verdict'], at: AT })
      : correcting(theirs, asked, fix, { at: AT });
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

  it('takes back the no to words that are typed, and to no others', () => {
    const p = project(['evler', 'Ev', 'Went', 'gölde', 'kol', 'kolda'].map((word) => ({ word, verdict: 'no' })));
    const { pattern } = teach(p, 'ev', ['evler', 'evde', 'went']);
    expect([...p.decisions.keys()]).toEqual(['gölde', 'kol', 'kolda']);
    // What is said about a word is not said about all its forms.
    addMembers(p, pattern, { chosen: ['kol'], bulk: ['göl'], refused: [] });
    expect([...p.decisions.keys()]).toEqual(['gölde', 'kolda']);
    // Nothing is typed but the word whose endings are meant.
    p.decisions.set('evler', { word: 'evler', verdict: 'no' }).set('ev', { word: 'ev', verdict: 'no' });
    teach(p, 'ev', []);
    expect([...p.decisions.keys()]).toEqual(['gölde', 'kolda', 'evler', 'ev']);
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
