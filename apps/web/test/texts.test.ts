import { packProject, wordKey } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyChange } from '../src/state/change.ts';
import { changesBetween, effectOf, hyphenEffect } from '../src/worker/effect.ts';
import { readList, readText } from '../src/worker/reading.ts';
import { movedDecisions, outdatedPatterns, respell } from '../src/worker/respell.ts';
import { linesOf, textFacts } from '../src/worker/text-facts.ts';
import { createViews } from '../src/worker/view.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const viewOf = createViews();
const bytes = (text: string) => new TextEncoder().encode(text);
const project = projectWith([source('a', 'Ọmọ náà wá sí ilé. Ọmọ dára.')]);

describe('a file becomes a text', () => {
  const read = (name: string, content: Uint8Array | string, encoding?: string) =>
    readText(project, { name, bytes: typeof content === 'string' ? bytes(content) : content, encoding });

  it('brings its title and its own id', () => {
    const text = read('Ìtàn mi.txt', 'Ọmọ náà wá.');
    expect(text).toMatchObject({ source: { title: 'Ìtàn mi', text: 'Ọmọ náà wá.', shareText: true }, damaged: 0, looksLikeList: false });
  });

  it('says why a file is no text, each kind for itself', () => {
    const problem = (name: string, content: Uint8Array | string) => (read(name, content) as { problem: string }).problem;
    expect(problem('a.pdf', '%PDF-1.7 …')).toBe('pdf');
    expect(problem('letter.doc', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe('old-document');
    expect(problem('letter.rtf', '{\\rtf1 abc}')).toBe('old-document');
    expect(problem('yo.dic', '2\nọmọ\nilé\n')).toBe('word-list');
    expect(problem('dict-yo.oxt', new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('dictionary');
    expect(problem('yo.XPI', new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('dictionary');
    expect(problem('mine.spellseed', packProject(project))).toBe('project');
    expect(problem('photo.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70]))).toBe('unknown-kind');
    expect(problem('numbers.txt', '1 2 3 4\n')).toBe('no-letters');
    expect(problem('empty.txt', '')).toBe('no-letters');
  });

  it('asks when the bytes could mean several things, and then does as it is told', () => {
    const old = new Uint8Array([...'Et k'].map((char) => char.charCodeAt(0)).concat([0xe5, 0x72, 0x20, 0xe5, 0x72]));
    const question = read('old.txt', old) as { previews: { encoding: string }[] };
    expect(question.previews.length).toBeGreaterThan(1);
    expect(question.previews.length).toBeLessThanOrEqual(10);
    const answer = read('old.txt', old, 'windows-1252') as { source: { text: string } };
    expect(answer.source.text).toBe('Et kår år');
  });

  it('counts what is lost, and notices a list', () => {
    expect(read('a.txt', 'Ọm\ufffd náà w\ufffd')).toMatchObject({ damaged: 2 });
    const list = Array.from({ length: 60 }, (_, i) => `w${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    expect(read('a.txt', list.join('\n'))).toMatchObject({ looksLikeList: true });
    expect(read('a.txt', list.slice(0, 40).join('\n'))).toMatchObject({ looksLikeList: false });
    expect(read('a.txt', list.map((word) => `${word} wá sí ilé`).join('\n'))).toMatchObject({ looksLikeList: false });
    expect(read('a.txt', Array.from({ length: 60 }, () => 'ọmọ').join('\n'))).toMatchObject({ looksLikeList: false });
  });
});

describe('a file becomes a list of words', () => {
  const start = { ...project, decisions: new Map([['ilé', no('ilé')]]) };
  const inTexts = (word: string) => viewOf(start).lexicon.byKey.has(wordKey(word, start.language.casing));
  const read = (name: string, text: string) => readList(start, inTexts, { name, bytes: bytes(text), encoding: undefined });

  it('says what goes in and what does not', () => {
    expect(read('list.txt', 'ọmọ\nIlé\nìwé\nọmọ\nnew york\n--\nintel·ligent\n')).toEqual({
      title: 'list', words: ['ọmọ', 'ìwé'], decided: 1, inTexts: 1, skipped: 2, unfit: { count: 1, examples: ['intel·ligent'] }, isDictionary: false,
    });
  });

  it('asks again about small letters when only the capital was accepted', () => {
    const other = { ...start, decisions: new Map([['Ọmọ', yes('Ọmọ')], ['ìwé', yes('ìwé')], ['Ilé', no('Ilé')]]) };
    const list = readList(other, () => false, { name: 'a.txt', bytes: bytes('ọmọ\nÌwé\nilé\nỌMỌ\n'), encoding: undefined });
    expect(list).toMatchObject({ words: ['ọmọ'], decided: 3 });
  });

  it('writes the words as the project does', () => {
    const { language, clean } = start;
    const other = { ...start, language: { ...language, apostrophe: 'ʼ', wordChars: 'ʼ-' }, clean: { ...clean, replacements: [{ from: 'ǝ', to: 'ẹ' }] } };
    expect(readList(other, () => false, { name: 'a.txt', bytes: bytes("n'ǝbùn\n"), encoding: undefined })).toMatchObject({ words: ['nʼẹbùn'] });
  });

  it('knows a dictionary, whose endings it cannot take', () => {
    expect(read('yo.dic', '2\nọmọ/A\nìwé\n')).toMatchObject({ words: ['ọmọ', 'ìwé'], isDictionary: true });
  });
});

describe('what the texts are like', () => {
  it('says how much rests on one text alone', () => {
    const two = projectWith([source('a', 'ọmọ ilé ilé'), source('b', 'ọmọ ìwé')]);
    expect(textFacts(two, viewOf(two))).toMatchObject({ words: { a: 3, b: 2 }, onlyInOneText: 3 / 5 });
    expect(textFacts(project, viewOf(project)).onlyInOneText).toBeNull();
    const without = { ...two, sources: [two.sources[0]!, { ...two.sources[1]!, text: undefined }] };
    expect(textFacts(without, viewOf(without)).onlyInOneText).toBeNull();
  });

  it('finds the lines a note is about, as they were added', () => {
    const several = projectWith([source('a:b', 'one\ntwo\n\nfour')]);
    expect(linesOf(several, ['a:b:2', 'a:b:4', 'a:b:9', 'x:1'])).toEqual([
      { key: 'a:b:2', line: 2, text: 'two' },
      { key: 'a:b:4', line: 4, text: 'four' },
    ]);
  });
});

describe('what other settings would do', () => {
  const at = (text: string, draft: Parameters<typeof effectOf>[2], more = {}) => {
    const start = projectWith([source('a', text)], more);
    return { start, effect: effectOf(start, viewOf(start), draft) };
  };

  it('shows words of the text before and after', () => {
    const { effect } = at('Ilé-ìwé náà dára. Ilé-ìwé tuntun.', { language: { wordChars: "'" } });
    expect(effect).toMatchObject({ places: 2, distinct: [4, 5], examples: [{ before: ['ilé-ìwé'], after: ['ilé', 'ìwé'] }] });
    expect(at('ọmọ náà', { language: { wordChars: "'" } }).effect).toMatchObject({ places: 0, examples: [] });
  });

  it('leads to exactly what it announced', () => {
    const { start, effect } = at("n'ilé n'ilé n’ọmọ ọmọ", { language: { apostrophe: '’', wordChars: '’-' } }, {
      decisions: new Map([["n'ilé", yes("n'ilé")], ['ọmọ', yes('ọmọ')]]),
    });
    expect(effect.answers).toBe(1);
    const { project: after } = applyChange(start, effect.change);
    expect([...after.decisions.keys()].sort()).toEqual(['n’ilé', 'ọmọ']);
    expect(viewOf(after).lexicon.entries).toHaveLength(effect.distinct[1]);
    expect(viewOf(after).accepts('n’ilé')).toBe(true);
  });

  it('changes nothing in the project it is asked about', () => {
    const { start } = at('ọmọ', {});
    const before = packProject(start);
    effectOf(start, viewOf(start), { clean: { replacements: [{ from: 'ọ', to: 'o' }] } });
    expect(packProject(start)).toEqual(before);
  });

  it('tells what the hyphen rule brings', () => {
    const start = projectWith([source('a', 'ilé-ìwé ilé-ìwé ilé-ọjà')], { decisions: new Map([['ilé', yes('ilé')], ['ìwé', yes('ìwé')]]) });
    expect(hyphenEffect(start, viewOf(start))).toEqual({ words: 1, examples: ['ilé-ìwé'] });
  });
});

it('the differences of two lines explain the whole of both', async () => {
  const words = fc.array(fc.constantFrom('a', 'b', 'c', 'd'), { maxLength: 12 });
  await fc.assert(
    fc.property(words, words, (before, after) => {
      const changes = changesBetween(before, after);
      const count = (list: string[]) => list.length;
      expect(before.length - after.length).toBe(changes.reduce((sum, change) => sum + count(change.before) - count(change.after), 0));
      expect(changes.length === 0).toBe(before.join() === after.join());
      for (const change of changes) expect(change.before).not.toEqual(change.after);
    }),
  );
});

describe('answers under a new spelling', () => {
  const { language, clean } = project;
  const replaced = { ...clean, replacements: [{ from: 'ǝ', to: 'ẹ' }] };
  const moved = (decisions: ReturnType<typeof yes>[]) => {
    const start = { ...project, decisions: new Map(decisions.map((decision) => [decision.word, decision])) };
    return movedDecisions(start, { ...start, clean: replaced });
  };

  it('spells word by word, also around hyphens at an end', () => {
    expect(respell(['ǝbùn', 'ab-', 'cd', 'two words', ''], language, replaced).map(({ word }) => word)).toEqual(['ẹbùn', null, 'cd', null, null]);
  });

  it('go along, except where the new spelling has its own', () => {
    expect(moved([yes('ǝbùn'), yes('ilé')])).toEqual([['ǝbùn', null], ['ẹbùn', { ...yes('ǝbùn'), word: 'ẹbùn' }]]);
    expect(moved([yes('ǝbùn'), no('ẹbùn')])).toEqual([['ǝbùn', null]]);
  });

  it('a mistake that is now read as the right word loses its correction', () => {
    const [, next] = moved([{ ...no('ǝbùn'), fix: 'ẹbùn' }])[1]!;
    expect(next).not.toHaveProperty('fix');
    expect(moved([{ ...no('ibùn'), fix: 'ǝbùn' }])).toEqual([['ibùn', { ...no('ibùn'), fix: 'ẹbùn' }]]);
  });

  it('counts the taught endings that stay behind', () => {
    const pattern = { example: { base: 'ǝbùn', forms: ['ǝbùnni'] }, members: [] };
    const start = { ...project, patterns: [pattern, { ...pattern, example: { base: 'ilé', forms: ['iléni'] } }] } as unknown as typeof project;
    expect(outdatedPatterns(start, { ...start, clean: replaced })).toBe(1);
    expect(outdatedPatterns(start, start)).toBe(0);
  });
});
