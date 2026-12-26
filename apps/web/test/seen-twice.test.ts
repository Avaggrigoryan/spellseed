import { describe, expect, it } from 'vitest';
import { seenTwice } from '../src/worker/seen-twice.ts';
import { createViews } from '../src/worker/view.ts';
import { wordRows } from '../src/worker/word-rows.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const TEXT = 'ilé ilé ilé ọmọ ọmọ ọja ọja bàtà bàtà zebra';

describe('words seen twice', () => {
  const viewOf = createViews();
  const project = projectWith([source('a', TEXT)], { decisions: new Map([['ọja', no('ọja')], ['bàtà', yes('bàtà')]]) });

  it('are those that nobody has answered and that three occurrences leave open', () => {
    expect(seenTwice(project, viewOf(project))).toEqual({ textWords: 10, words: ['ọmọ'] });
  });

  it('are the same whatever the rule is now', () => {
    for (const change of [{ autoAccept: false }, { autoMinCount: 5 }, { autoMinCount: 2 }]) {
      const changed = { ...project, review: { ...project.review, ...change } };
      expect(seenTwice(changed, viewOf(changed)), JSON.stringify(change)).toEqual({ textWords: 10, words: ['ọmọ'] });
    }
  });

  it('are the very words that go in when the number is two', () => {
    const { words } = seenTwice(project, viewOf(project));
    const accepted = { ...project, review: { ...project.review, autoMinCount: 2 } };
    const auto = wordRows(accepted, viewOf(accepted), { search: '', standing: 'auto', order: 'often', visit: 0 }, 0, 100).rows.map(({ word }) => word);
    expect(auto).toEqual(['ilé', ...words]);
  });
});
