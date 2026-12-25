import type { Decision, Project } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { correcting, deciding, decisionOn, forgetting, readWord } from '../src/screens/project/words/answers.ts';
import { sortOut } from '../src/screens/project/words/AddWords.tsx';
import { keyName } from '../src/screens/project/words/keys.ts';
import { Review } from '../src/screens/project/words/review.ts';
import { reviewer, setReviewer, signature } from '../src/screens/project/words/reviewer.ts';
import { applyChange } from '../src/state/change.ts';
import type { WordCard } from '../src/worker/word-cards.ts';
import { no, projectWith, yes } from './helpers.ts';

const withDecisions = (...decisions: Decision[]) => projectWith([], { decisions: new Map(decisions.map((each) => [each.word, each])) });
const later = (word: string): Decision => ({ word, verdict: 'later' });
const apply = (project: Project, decisions: ReturnType<typeof deciding>) => applyChange(project, { decisions }).project;

describe('answers', () => {
  it('leave one decision per word, whichever capitals an earlier one had', () => {
    const project = withDecisions(no('Ilé'), yes('ILÉ'), yes('ọmọ'));
    const { decisions } = apply(project, deciding(project, [yes('ilé')]));
    expect([...decisions.values()]).toEqual([yes('ọmọ'), yes('ilé')]);
  });

  it('are found under any capitals', () => {
    const project = withDecisions(no('Ilé'));
    expect(decisionOn(project, 'ilé')).toEqual(no('Ilé'));
    expect(decisionOn(project, 'ILÉ')).toEqual(no('Ilé'));
    expect(decisionOn(project, 'ile')).toBeUndefined();
  });

  it('can be taken back, and nothing happens where there is none', () => {
    const project = withDecisions(no('Ilé'), yes('ọmọ'));
    expect(forgetting(project, ['ilé', 'ọba'])).toEqual([['Ilé', null]]);
    expect(forgetting(projectWith(), ['ilé'])).toEqual([]);
  });

  it('correct a word: it stays out with the right one as suggestion, and the right one goes in', () => {
    const project = projectWith();
    expect([...apply(project, correcting(project, 'ile', 'ilé', { by: 'Adé', at: '2030-01-02' })).decisions.values()]).toEqual([
      { ...no('ile'), fix: 'ilé', by: 'Adé', at: '2030-01-02' },
      { ...yes('ilé'), by: 'Adé', at: '2030-01-02' },
    ]);
  });

  it('keep the name of whoever accepted the right word before', () => {
    const project = withDecisions({ ...yes('ilé'), by: 'Bọ́lá' });
    expect(correcting(project, 'ile', 'ilé', { by: 'Adé' })).toEqual([['ile', { ...no('ile'), fix: 'ilé', by: 'Adé' }]]);
  });

  it('that only change the capitals accept the word in the other spelling and refuse nothing', () => {
    const project = withDecisions(yes('ama'));
    expect([...apply(project, correcting(project, 'ama', 'Ama', {})).decisions.values()]).toEqual([yes('Ama')]);
  });
});

describe('a word that was typed', () => {
  const { language } = projectWith();
  it('is one word, in the spelling of the project', () => {
    expect(readWord('  ilé ', language)).toBe('ilé');
    expect(readWord('ile\u0301', language)).toBe('ilé');
    expect(readWord('go’at', language)).toBe("go'at");
    expect(readWord('ilé-ọmọ', language)).toBe('ilé-ọmọ');
  });
  it('is refused when it is none, or more than one', () => {
    for (const text of ['', '  ', 'ilé ọmọ', '12', 'ilé.', '(ilé)', 'ilé/ọmọ']) expect(readWord(text, language)).toBeNull();
  });
});

it('sorts out words added by hand', () => {
  const project = withDecisions(yes('ilé'), no('ọba'));
  expect(sortOut('ọmọ, Ilé\nọba ọmọ 12', project)).toEqual({ words: ['ọmọ', 'ọba'], known: 1, refused: 1 });
});

describe('keys', () => {
  it('mean the letter that is printed on them, whatever the keyboard writes', () => {
    expect(keyName({ key: 'n', code: 'KeyN' })).toBe('n');
    expect(keyName({ key: 'Y', code: 'KeyY' })).toBe('y');
    expect(keyName({ key: 'н', code: 'KeyY' })).toBe('y');
    expect(keyName({ key: 'ArrowLeft', code: 'ArrowLeft' })).toBe('ArrowLeft');
    // A German keyboard has Y where an English one has Z: what it writes counts.
    expect(keyName({ key: 'y', code: 'KeyZ' })).toBe('y');
  });
});

describe('the name on the answers', () => {
  it('is there only when somebody gave one, and then with the date', () => {
    expect(signature()).toEqual({});
    setReviewer('  Adé   Bọ́lá ');
    expect(signature(new Date(2030, 0, 2))).toEqual({ by: 'Adé Bọ́lá', at: '2030-01-02' });
    setReviewer('');
    expect(reviewer.value).toBe('');
    expect(signature()).toEqual({});
  });
});

const card = (word: string): WordCard => ({ word, count: 1, sources: 1, standing: 'open', reasons: [], sentences: [] });

describe('going through the words', () => {
  /** A review of a project that answers change. */
  function begin(words = ['a', 'b', 'c', 'd']) {
    let project = projectWith();
    const review = new Review(() => project);
    review.receive(words.map(card), true);
    const answer = (decision: Decision) => {
      const before = project;
      project = apply(project, deciding(project, [decision]));
      review.next();
      return before;
    };
    const takeBack = (before: Project) => {
      const now = project;
      project = before;
      review.follow(now, project);
    };
    return { review, answer, takeBack, shown: () => review.current.value?.word };
  }

  it('shows the next word without waiting for the worker', () => {
    const { answer, shown } = begin();
    expect(shown()).toBe('a');
    answer(yes('a'));
    expect(shown()).toBe('b');
    answer(no('b'));
    expect(shown()).toBe('c');
  });

  it('is not led back to answered words by cards from before the answer', () => {
    const { review, answer, shown } = begin(['a', 'b']);
    answer(yes('a'));
    answer(yes('b'));
    expect(shown()).toBeUndefined();
    review.receive(['a', 'b', 'c'].map(card), true);
    expect(shown()).toBe('c');
  });

  it('leaves the word on the screen alone when new cards arrive', () => {
    const { review, shown } = begin();
    review.receive(['x', 'y'].map(card), true);
    expect(shown()).toBe('a');
    review.next();
    expect(shown()).toBe('x');
  });

  it('goes back and forth, and remembers what was passed by', () => {
    const { review, answer, shown } = begin();
    expect(review.canGoBack.value).toBe(false);
    review.next();
    answer(yes('b'));
    expect(shown()).toBe('c');
    expect(review.passed.value).toEqual(['a', 'c']);
    review.back();
    review.back();
    expect(shown()).toBe('a');
    review.next();
    review.next();
    expect(shown()).toBe('c');
  });

  it('returns to the word whose answer was undone', () => {
    const { answer, takeBack, shown } = begin();
    const before = answer(yes('a'));
    answer(yes('b'));
    takeBack(before);
    expect(shown()).toBe('b');
  });

  it('asks again about words put off only when those are gone through', () => {
    const { review, answer, shown } = begin(['a', 'b']);
    answer(later('a'));
    expect(shown()).toBe('b');
    review.start('later');
    review.receive([card('a')], true);
    expect(shown()).toBe('a');
  });

  it('is done when the latest cards hold nothing new, and goes on only when somebody wants that', () => {
    const { review, answer, takeBack, shown } = begin(['a', 'b']);
    answer(yes('a'));
    const before = answer(yes('b'));
    // These were put together before the last answers.
    review.receive(['a', 'b'].map(card), false);
    expect([shown(), review.isDone.value]).toEqual([undefined, false]);
    review.receive([], true);
    expect(review.isDone.value).toBe(true);
    // Another rule brings words back while somebody is still busy with the rule.
    review.receive(['c', 'd'].map(card), true);
    expect([shown(), review.isDone.value]).toEqual([undefined, true]);
    // Undo leads to its word nevertheless, and from there it goes on.
    takeBack(before);
    expect([shown(), review.isDone.value]).toEqual(['b', false]);
    answer(yes('b'));
    expect([shown(), review.isDone.value]).toEqual(['c', false]);
    // Without a word, and with others perhaps on their way.
    answer(yes('c'));
    answer(yes('d'));
    expect([shown(), review.isDone.value]).toEqual([undefined, false]);
  });

  it('goes on after the end with the words that have come back', () => {
    const { review, shown } = begin([]);
    expect(review.isDone.value).toBe(true);
    review.next();
    expect(review.isDone.value).toBe(true);
    review.receive(['c'].map(card), true);
    expect(shown()).toBeUndefined();
    review.next();
    expect([shown(), review.isDone.value]).toEqual(['c', false]);
    review.receive([], true);
    review.start('open');
    expect(review.isDone.value).toBe(false);
  });

  it('shows a word somebody asked for, and goes on with the one it interrupted', () => {
    const { review, shown } = begin();
    review.show(card('z'));
    expect(shown()).toBe('z');
    review.next();
    expect(shown()).toBe('a');
    review.show(card('z'));
    expect(shown()).toBe('z');
    review.next();
    expect(shown()).toBe('a');
  });
});
