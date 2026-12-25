import { exampleProject, formsOf, type Pattern, type PatternMember, type Project } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { AT_ONCE, Checking } from '../src/screens/project/endings/checking.ts';
import { newOps, newPattern, reshape, toMember, untouched, withMembers, withoutMember } from '../src/screens/project/endings/patterns.ts';
import { formRow, patternFacts, patternRows, relativesOf, starters, suggestions, type FormRow } from '../src/worker/endings.ts';
import { createViews } from '../src/worker/view.ts';
import { no, projectWith, source } from './helpers.ts';

const view = createViews();
const STEMS = ['tala', 'mira', 'kovo', 'dusi', 'pelu', 'rima', 'sovu', 'nori', 'gami', 'luko', 'bena', 'fari', 'zuto', 'wina', 'hado', 'jeru'];
const text = STEMS.flatMap((stem, index) => [stem, `${stem}no`, ...(index % 2 ? [`${stem}ka`] : []), ...(index % 3 ? [`${stem}shi`] : [])]).join(' ');

function taught(more: Partial<Pattern> = {}, change: Partial<Project> = {}) {
  const base = projectWith([source('a', text)], change);
  const pattern = { ...newPattern(base, { base: 'tala', forms: ['talano', 'talaka'], name: '' }), ...more };
  return { pattern, project: { ...base, patterns: [pattern] } };
}
const yes = (word: string, except: number[] = []): PatternMember => ({ word, verdict: 'yes', except });

describe('teaching a word', () => {
  it('makes a pattern with an id of its own', () => {
    const { project, pattern } = taught();
    expect(pattern).toMatchObject({ id: 'tala', name: 'tala', enabled: true, members: [yes('tala')] });
    expect(newPattern(project, { base: 'tala', forms: ['talashi'], name: 'plural' })).toMatchObject({ id: 'tala-2', name: 'plural' });
  });

  it('gives a new form only to words that are checked from now on, unless told otherwise', () => {
    const { pattern } = taught({ members: [yes('tala'), yes('mira', [1]), { word: 'kovo', verdict: 'no', except: [] }] });
    const lesson = { base: 'tala', forms: ['talashi', 'talaka', 'talano'], name: 'cases' };
    expect(newOps(pattern, lesson)).toHaveLength(1);
    const changed = reshape(pattern, lesson, false);
    expect(changed).toMatchObject({ id: 'tala', name: 'cases', members: [yes('tala'), yes('mira', [0, 1]), { word: 'kovo', verdict: 'no', except: [] }] });
    expect(formsOf(changed, 'mira')).toEqual(['mirashi', 'miraka', 'mirano']);
    expect(reshape(pattern, lesson, true).members[1]).toEqual(yes('mira', [1]));
  });

  it('forgets a form that was taken out, and keeps the first word when another one is taught', () => {
    const { pattern } = taught({ members: [yes('tala'), yes('mira', [0, 1])] });
    const changed = reshape(pattern, { base: 'pelu', forms: ['peluka'], name: '' }, false);
    expect(changed.example).toEqual({ base: 'pelu', forms: ['peluka'] });
    expect(changed.name).toBe('pelu');
    expect(changed.members).toEqual([yes('pelu'), yes('tala'), yes('mira', [0])]);
  });

  it('keeps the note on a form', () => {
    const { pattern } = taught();
    const labelled = { ...pattern, ops: pattern.ops.map((op, index) => ({ ...op, label: `form ${index}` })) };
    expect(reshape(labelled, { base: 'tala', forms: ['talaka', 'talashi'], name: '' }, false).ops.map(({ label }) => label)).toEqual(['form 1', undefined]);
  });
});

describe('rows of words that may behave alike', () => {
  it('say which forms are in the texts, which are guessed and which are kept out', () => {
    const { project } = taught({}, { decisions: new Map([['dusika', no('dusika')]]) });
    expect(formRow(project, view(project), 'tala', 'mira')).toEqual({
      word: 'mira', count: 1, forms: [{ text: 'mirano', standing: 'seen' }, { text: 'miraka', standing: 'seen' }],
    });
    expect(formRow(project, view(project), 'tala', 'kovo')!.forms[1]).toEqual({ text: 'kovoka', standing: 'guessed' });
    const dusi = formRow(project, view(project), 'tala', 'dusi')!;
    expect(dusi.forms[1]).toEqual({ text: 'dusika', standing: 'refused' });
    expect(untouched(dusi)).toEqual({ out: false, off: new Set([1]) });
    expect(formRow(project, view(project), 'other', 'mira')).toBeNull();
  });

  it('keep the words on the screen and have the next ones ready', () => {
    const { project } = taught();
    const ask = (now: string[], passed: string[] = []) => patternRows(project, view(project), { id: 'tala', now, passed, count: 4 });
    const first = ask([]);
    expect(first.rows).toHaveLength(4);
    expect(first.next).toHaveLength(4);
    expect(first.candidates).toBe(STEMS.length - 1);
    const now = first.next.map(({ word }) => word);
    const second = ask(now, first.rows.map(({ word }) => word));
    expect(second.rows.map(({ word }) => word)).toEqual(now);
    const all = [...first.rows, ...second.rows, ...second.next].map(({ word }) => word);
    expect(new Set(all).size).toBe(all.length);
    expect(patternRows(project, view(project), { id: 'gone', now: [], passed: [], count: 4 })).toEqual({ rows: [], next: [], candidates: 0, bulk: null });
  });

  it('offer the rest together only after enough was checked, without the forms kept out', () => {
    const base = exampleProject();
    const pattern = newPattern(base, { base: 'hevi', forms: ['hevinö', 'hevike'], name: '' });
    const ask = (members: PatternMember[], decisions = base.decisions) => {
      const project = { ...base, decisions, patterns: [withMembers(pattern, members)] };
      return patternRows(project, view(project), { id: pattern.id, now: [], passed: [], count: 14 });
    };
    const { rows } = ask([]);
    expect(ask(rows.slice(0, 10).map(({ word }) => yes(word))).bulk).toBeNull();
    const checked = rows.slice(0, 11).map(({ word }) => yes(word));
    const { bulk } = ask(checked);
    expect(bulk).toMatchObject({ checked: 12, right: 12 });
    expect(bulk!.members.every(({ via, verdict }) => via === 'bulk' && verdict === 'yes')).toBe(true);
    expect(ask(checked.map((member) => ({ ...member, except: [0] }))).bulk).toBeNull();

    const { word } = bulk!.members[0]!;
    const project = { ...base, patterns: [pattern] };
    const [form] = formRow(project, view(project), pattern.id, word)!.forms;
    expect(form!.standing).toBe('guessed');
    const without = ask(checked, new Map([[form!.text, no(form!.text)]])).bulk!.members.find((member) => member.word === word);
    expect(without?.except).toEqual([0]);
  });
});

describe('what a pattern does', () => {
  it('is counted from the texts and the words it has', () => {
    const { project } = taught({ members: [yes('tala'), yes('kovo'), { ...yes('mira', [1]), via: 'bulk' }, { word: 'dusi', verdict: 'no', except: [] }] });
    // tala talano talaka, kovo kovono kovoka, mira mirano. Only talaka and kovoka are not in the texts.
    expect(patternFacts(project, view(project))).toEqual([
      { id: 'tala', words: 3, unseen: 1, refused: 1, forms: 8, inTexts: 6, explains: 6 },
    ]);
  });

  it('counts forms that follow no rule, and explains nothing while it is switched off', () => {
    const base = projectWith([source('a', 'go went')]);
    const pattern = newPattern(base, { base: 'go', forms: ['went', 'gone'], name: '' });
    const project = { ...base, patterns: [pattern] };
    expect(patternFacts(project, view(project))[0]).toMatchObject({ forms: 3, inTexts: 2, explains: 2 });
    const off = { ...base, patterns: [{ ...pattern, enabled: false }] };
    expect(patternFacts(off, view(off))[0]).toMatchObject({ explains: 0 });
  });
});

describe('help with the first word', () => {
  it('finds words of the texts that may be forms of it', () => {
    const { project } = taught({}, { decisions: new Map([['talashi', no('talashi')]]) });
    expect(relativesOf(project, view(project), 'mira', 5)).toEqual(expect.arrayContaining(['mirano', 'miraka', 'mirashi']));
    expect(relativesOf(project, view(project), 'tala', 5)).toEqual(['talano']);
    expect(relativesOf(project, view(project), 'x', 5)).toEqual([]);
  });

  it('names the closest ones first and names of people last', () => {
    const project = projectWith([source('a', 'tala Talavir ate. Talavir talanoshi talan talamike Talavir')]);
    expect(relativesOf(project, view(project), 'tala', 5)).toEqual(['talan', 'talamike', 'talanoshi', 'Talavir']);
    expect(relativesOf(project, view(project), 'Tala', 5)[0]).toBe('talan');
  });

  it('suggests endings and words that occur with several of them', () => {
    const project = projectWith([source('a', text)]);
    expect(suggestions(project, view(project)).map(({ op }) => op.suf.add)).toEqual(expect.arrayContaining(['no', 'shi']));
    const found = starters(project, view(project), 3);
    for (const { word } of found) expect(STEMS).toContain(word);
  });
});

describe('checking words', () => {
  const row = (word: string): FormRow => ({ word, count: 1, forms: [{ text: `${word}no`, standing: 'seen' }, { text: `${word}ka`, standing: 'refused' }] });
  const answer = (rows: string[], next: string[]) => ({ rows: rows.map(row), next: next.map(row), candidates: 9, bulk: null });
  const receive = (checking: Checking, rows: string[], next: string[], now = pattern) => checking.receive(answer(rows, next), now, checking.now.value);
  const batch = (letter: string) => Array.from({ length: AT_ONCE }, (_, index) => letter + index);
  const [first, second] = [batch('a'), batch('b')];
  const { pattern } = taught();

  it('shows the next words at once, and never those that were answered', () => {
    const checking = new Checking();
    receive(checking, first, second);
    expect(checking.now.value).toEqual(first);
    const before = checking.now.value;
    const answered = withMembers(pattern, checking.rows.value.map((each) => toMember(each, checking.markOf(each))));
    expect(answered.members.slice(1)).toEqual(first.map((word) => yes(word, [1])));
    checking.next(answered);
    const shown = () => checking.rows.value.map(({ word }) => word);
    expect(shown()).toEqual(second);
    // An answer to the question from before knows only some of them.
    checking.receive(answer(['c0', ...second.slice(1)], []), answered, before);
    expect(shown()).toEqual(second);
    receive(checking, second, batch('c'), answered);
    expect(shown()).toEqual(second);
  });

  it('goes on when the words on the screen were accepted with the rest', () => {
    const checking = new Checking();
    receive(checking, first, second);
    receive(checking, second, [], withMembers(pattern, first.map((word) => yes(word))));
    expect(checking.now.value).toEqual(second);
  });

  it('keeps marks, also through undo', () => {
    const checking = new Checking();
    receive(checking, ['a', 'b'], []);
    checking.mark(row('a'), { out: true, off: new Set() });
    const answered = withMembers(pattern, checking.rows.value.map((each) => toMember(each, checking.markOf(each))));
    expect(answered.members[1]).toEqual({ word: 'a', verdict: 'no', except: [] });
    checking.next(answered);
    expect(checking.now.value).toEqual([]);
    checking.follow(answered, pattern);
    expect(checking.now.value).toEqual(['a', 'b']);
    expect(checking.markOf(row('a')).out).toBe(true);
  });

  it('does not bring back thousands when a step for many is undone', () => {
    const checking = new Checking();
    const many = withMembers(pattern, Array.from({ length: AT_ONCE + 1 }, (_, index) => yes(`w${index}`)));
    checking.follow(many, pattern);
    expect(checking.now.value).toEqual([]);
  });

  it('passes words by until they are wanted again', () => {
    const checking = new Checking();
    receive(checking, first, second);
    checking.pass(pattern);
    expect(checking.now.value).toEqual(second);
    checking.pass(pattern);
    expect([checking.now.value, checking.passed.value]).toEqual([[], [...first, ...second]]);
    checking.passedBack();
    receive(checking, first, second);
    expect(checking.now.value).toEqual(first);
  });

  it('leaves an empty list as it is, for another one would be asked about again, without end', () => {
    const checking = new Checking();
    receive(checking, ['a'], []);
    checking.pass(pattern);
    const nothing = checking.now.value;
    expect(nothing).toEqual([]);
    receive(checking, ['a'], []);
    receive(checking, [], []);
    expect(checking.now.value).toBe(nothing);
  });

  it('takes an answer back', () => {
    expect(withoutMember(withMembers(pattern, [yes('a')]), 'a')).toEqual(pattern);
  });
});
