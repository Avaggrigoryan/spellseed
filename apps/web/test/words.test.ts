import { batch, effect, signal, untracked } from '@preact/signals';
import { createChecker } from '@spellseed/checker';
import { buildLexicon, decisionsOn, settlingFor, type Decision, type Project, type Verdict } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { answerOn, correcting, deciding, forgetting, readWord, rightCapitals } from '../src/screens/project/words/answers.ts';
import { sortOut } from '../src/screens/project/words/AddWords.tsx';
import { keyName } from '../src/screens/project/words/keys.ts';
import { Review } from '../src/screens/project/words/review.ts';
import { reviewer, setReviewer, signature } from '../src/screens/project/words/reviewer.ts';
import { applyChange } from '../src/state/change.ts';
import { live } from '../src/state/live.ts';
import { createViews } from '../src/worker/view.ts';
import { nextCards, type WordCard } from '../src/worker/word-cards.ts';
import { wordRows } from '../src/worker/word-rows.ts';
import { deferred, no, projectWith, settle, source, yes } from './helpers.ts';

const withDecisions = (...decisions: Decision[]) => projectWith([], { decisions: new Map(decisions.map((each) => [each.word, each])) });
const later = (word: string): Decision => ({ word, verdict: 'later' });
const apply = (project: Project, decisions: ReturnType<typeof deciding>) => applyChange(project, { decisions }).project;

/** A word as the texts have it, or one that they do not have. */
const asked = (word: string, project: Project) => ({ word, settling: settlingFor(word, buildLexicon(project), project.language.casing) });
const written = (project: Project) => ([...project.decisions.values()]);
const LAGOS = 'Mo dé lagos. Mo rí lagos. Lagos dára.';
/** What the finished dictionary says about these words. */
const passing = (project: Project, words: string[]) => {
  const { aff, dic } = createViews()(project).compiled;
  const checker = createChecker(aff, dic);
  return words.filter((word) => checker.check(word));
};

describe('answers', () => {
  it('leave one decision per word, whichever capitals an earlier one had', () => {
    const project = withDecisions(no('Ilé'), yes('ILÉ'), yes('ọmọ'));
    expect(written(apply(project, deciding(project, [asked('ilé', project)], { verdict: 'yes' })))).toEqual([yes('ọmọ'), yes('ilé')]);
  });

  it('are found under any capitals', () => {
    const project = withDecisions(no('Ilé'));
    expect(decisionsOn('ilé', project)).toEqual([no('Ilé')]);
    expect(decisionsOn('ILÉ', project)).toEqual([no('Ilé')]);
    expect(decisionsOn('ile', project)).toEqual([]);
  });

  it('can be taken back, and nothing happens where there is none', () => {
    const project = withDecisions(no('Ilé'), yes('ọmọ'));
    expect(forgetting(project, [asked('ilé', project), asked('ọba', project)])).toEqual([['Ilé', null]]);
    expect(forgetting(projectWith(), [asked('ilé', projectWith())])).toEqual([]);
  });

  it('about a word in small letters leave the name alone that is right with a capital', () => {
    const name = { ...yes('Lagos'), by: 'Adé' };
    const project = projectWith([source('a', LAGOS)], { decisions: new Map([['Lagos', name]]) });
    const lagos = asked('lagos', project);
    expect([answerOn(project, lagos), rightCapitals(project, lagos)]).toEqual([undefined, 'Lagos']);

    const refused = apply(project, deciding(project, [lagos], { verdict: 'no' }));
    expect(written(refused)).toEqual([name, no('lagos')]);
    expect(answerOn(refused, lagos)).toEqual(no('lagos'));
    expect(passing(refused, ['lagos', 'Lagos', 'LAGOS'])).toEqual(['Lagos', 'LAGOS']);
    expect(written(apply(refused, forgetting(refused, [lagos])))).toEqual([name]);
    // With small letters both are right, and the name says nothing more.
    expect(written(apply(project, deciding(project, [lagos], { verdict: 'yes' })))).toEqual([yes('lagos')]);
  });

  it('correct a word: it stays out with the right one as suggestion, and the right one goes in', () => {
    const project = projectWith();
    expect(written(apply(project, correcting(project, asked('ile', project), 'ilé', { by: 'Adé', at: '2030-01-02' })))).toEqual([
      { ...no('ile'), fix: 'ilé', by: 'Adé', at: '2030-01-02' },
      { ...yes('ilé'), by: 'Adé', at: '2030-01-02' },
    ]);
  });

  it('keep the name of whoever accepted the right word before', () => {
    const project = withDecisions({ ...yes('ilé'), by: 'Bọ́lá' });
    expect(correcting(project, asked('ile', project), 'ilé', { by: 'Adé' })).toEqual([['ile', { ...no('ile'), fix: 'ilé', by: 'Adé' }]]);
  });

  it('that only change the capitals keep the wrong ones out as well', () => {
    for (const [wrong, right, text] of [['lagos', 'Lagos', LAGOS], ['whatsapp', 'WhatsApp', 'Lo whatsapp. Lo whatsapp.']] as const) {
      const project = projectWith([source('a', text)], { decisions: new Map([[wrong, yes(wrong)]]) });
      const corrected = apply(project, correcting(project, asked(wrong, project), right, {}));
      expect(written(corrected)).toEqual([{ ...no(wrong), fix: right }, yes(right)]);
      expect(passing(corrected, [wrong, right])).toEqual([right]);
    }
  });

  it('are taken back without a word for the right one, which may be right all the same', () => {
    const project = projectWith([source('a', LAGOS)]);
    const corrected = apply(project, correcting(project, asked('lagos', project), 'Lagos', {}));
    expect(written(apply(corrected, forgetting(corrected, [asked('lagos', project)])))).toEqual([yes('Lagos')]);
    // The name has its own answer, so that a yes to it says nothing new.
    expect(answerOn(corrected, { word: 'Lagos', settling: ['Lagos'] })).toEqual(yes('Lagos'));
  });

  it('refuse nothing that would pass all the same', () => {
    const project = projectWith([source('a', 'Mo rí Rose. Bí Rose ṣe dé.')]);
    expect(written(apply(project, correcting(project, asked('Rose', project), 'rose', {})))).toEqual([yes('rose')]);
    // "IsiZulu" is how "isiZulu" begins a sentence.
    const zulu = projectWith([source('a', 'IsiZulu sihle. IsiZulu sithandwa.')]);
    const corrected = apply(zulu, correcting(zulu, asked('IsiZulu', zulu), 'isiZulu', {}));
    expect(written(corrected)).toEqual([yes('isiZulu')]);
    expect(passing(corrected, ['isizulu', 'isiZulu', 'IsiZulu'])).toEqual(['isiZulu', 'IsiZulu']);
  });

  it('keep the small letters out that were refused, when the name with capitals inside is refused or put off as well', () => {
    const start = projectWith([source('a', 'Lo whatsapp. Lo whatsapp. Lo whatsapp. Lo whatsapp. Lo WhatsApp. Lo WhatsApp.')]);
    const project = apply(start, correcting(start, asked('whatsapp', start), 'WhatsApp', {}));
    expect(passing(project, ['whatsapp', 'Whatsapp', 'WhatsApp'])).toEqual(['WhatsApp']);
    for (const verdict of ['no', 'later'] as const) {
      const answered = apply(project, deciding(project, [asked('WhatsApp', project)], { verdict }));
      expect(passing(answered, ['whatsapp', 'Whatsapp', 'WhatsApp', 'WHATSAPP'])).toEqual([]);
      expect(answerOn(answered, asked('WhatsApp', answered))?.verdict).toBe(verdict);
    }
  });

  it('about a word with capitals inside still count when another text has it in small letters', () => {
    const [name, slip] = [source('a', 'Lo WhatsApp. Lo WhatsApp. Lo WhatsApp.'), source('b', 'Lo whatsapp.')];
    for (const said of [no('WhatsApp'), yes('WhatsApp'), later('WhatsApp')]) {
      const before = projectWith([name], { decisions: new Map([[said.word, said]]) });
      const project = { ...before, sources: [name, slip] };
      const { lexicon, states } = createViews()(project);
      expect(states[lexicon.byKey.get('whatsapp')!]).toBe(said.verdict);
      expect(passing(project, ['whatsapp', 'WhatsApp'])).toEqual(said.verdict === 'yes' ? ['WhatsApp'] : []);
    }
    // Once most places have small letters, a no still holds. A yes is one to the name only.
    const small = { sources: [name, slip, source('c', 'Lo whatsapp. Lo whatsapp. Lo whatsapp.')] };
    expect(passing({ ...projectWith([], { decisions: new Map([['WhatsApp', no('WhatsApp')]]) }), ...small }, ['whatsapp', 'WhatsApp'])).toEqual([]);
  });

  it('do in the finished dictionary what the last one said, in every row of the list', async () => {
    const WAYS = ['whatsapp', 'Whatsapp', 'WhatsApp', 'WHATSAPP', 'isizulu', 'Isizulu', 'isiZulu', 'IsiZulu', 'ISIZULU'];
    const view = createViews();
    const step = fc.record({ row: fc.nat({ max: 9 }), answer: fc.constantFrom('yes', 'no', 'later', 'right'), right: fc.constantFrom(...WAYS) });
    await fc.assert(
      fc.property(fc.array(fc.constantFrom(...WAYS), { minLength: 1, maxLength: 9 }), fc.boolean(), fc.array(step, { maxLength: 5 }), (text, autoAccept, steps) => {
        const rule = { ...projectWith().review, autoAccept, autoMinCount: 2 };
        let project = projectWith([source('a', `ní ${text.join(' ní ')}`)], { review: rule });
        for (const { row, answer, right } of steps) {
          const { rows } = wordRows(project, view(project), { search: '', standing: 'all', order: 'often', visit: 0 }, 0, 99);
          const about = rows[row % rows.length]!;
          const before = passing(project, WAYS);
          if (answer === 'right') {
            // Another word altogether is no case of its own.
            if (right.toLowerCase() !== about.word.toLowerCase()) continue;
            project = apply(project, correcting(project, about, right, {}));
            expect(passing(project, [right])).toEqual([right]);
            continue;
          }
          project = apply(project, deciding(project, [about], { verdict: answer as Verdict }));
          expect(answerOn(project, about)?.verdict).toBe(answer);
          // A row that was accepted in other capitals says so, and another yes is one to those.
          const word = about.as ?? about.word;
          expect(passing(project, [word])).toEqual(answer === 'yes' ? [word] : []);
          // A no lets nothing in that was out before.
          if (answer !== 'yes') expect(before).toEqual(expect.arrayContaining(passing(project, WAYS)));
        }
      }),
      { numRuns: 200 },
    );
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
  const project = withDecisions(yes('ilé'), no('ọba'), yes('Kano'));
  expect(sortOut('ọmọ, Ilé\nọba ọmọ 12 kano KANO', project)).toEqual({ words: ['ọmọ', 'ọba', 'kano'], known: 2, refused: 1 });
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

const card = (word: string): WordCard => ({ word, settling: [word], count: 1, sources: 1, standing: 'open', reasons: [], sentences: [] });

describe('going through the words', () => {
  /** A review of a project that answers change. */
  function begin(words = ['a', 'b', 'c', 'd']) {
    let project = projectWith();
    let areLatest = true;
    const review = new Review(() => project, () => areLatest);
    const receive = (next: string[], latest = true) => {
      areLatest = latest;
      review.receive(next.map(card));
    };
    receive(words);
    const answer = ({ word, verdict }: Decision) => {
      const before = project;
      project = apply(project, deciding(project, [card(word)], { verdict }));
      areLatest = false;
      review.next();
      return before;
    };
    const takeBack = (before: Project) => {
      const now = project;
      project = before;
      review.follow(now, project);
    };
    return { review, receive, answer, takeBack, shown: () => review.current.value?.word };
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
    const { receive, answer, shown } = begin(['a', 'b']);
    answer(yes('a'));
    answer(yes('b'));
    expect(shown()).toBeUndefined();
    receive(['a', 'b', 'c'], false);
    expect(shown()).toBe('c');
  });

  it('leaves the word on the screen alone when new cards arrive', () => {
    const { review, receive, shown } = begin();
    receive(['x', 'y']);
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
    const { review, receive, answer, shown } = begin(['a', 'b']);
    answer(later('a'));
    expect(shown()).toBe('b');
    review.start('later');
    receive(['a']);
    expect(shown()).toBe('a');
  });

  it('is done when the latest cards hold nothing new, and goes on only when somebody wants that', () => {
    const { review, receive, answer, takeBack, shown } = begin(['a', 'b']);
    answer(yes('a'));
    const before = answer(yes('b'));
    // These were put together before the last answers.
    receive(['a', 'b'], false);
    expect([shown(), review.isDone.value]).toEqual([undefined, false]);
    receive([]);
    expect(review.isDone.value).toBe(true);
    // Another rule brings words back while somebody is still busy with the rule.
    receive(['c', 'd']);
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
    const { review, receive, shown } = begin([]);
    expect(review.isDone.value).toBe(true);
    review.next();
    expect(review.isDone.value).toBe(true);
    receive(['c']);
    expect(shown()).toBeUndefined();
    review.next();
    expect([shown(), review.isDone.value]).toEqual(['c', false]);
    // Passed by, and then looked at after all.
    receive([]);
    review.next();
    expect([shown(), review.isDone.value]).toEqual([undefined, true]);
    review.start('open');
    receive(['c']);
    expect([shown(), review.isDone.value]).toEqual(['c', false]);
  });

  it('asks about "lagos" although "Lagos" came in with a list of names', () => {
    const { review: rule } = projectWith();
    const project = projectWith([source('a', LAGOS)], { decisions: new Map([['Lagos', yes('Lagos')]]), review: { ...rule, autoAccept: false } });
    const { cards } = nextCards(project, createViews()(project), 'open', [], 10);
    const review = new Review(() => project, () => true);
    review.receive(cards);
    const shown = [];
    while (review.current.value) {
      shown.push(review.current.value.word);
      review.next();
    }
    expect(shown.sort()).toEqual(['dára', 'dé', 'lagos', 'mo', 'rí']);
  });

  it('never leaves anybody without a word or an end, whatever they do and however late the worker is', async () => {
    const view = createViews();
    const words = ['ilé', 'ọmọ', 'Lagos', 'lagos', 'ọba', 'Adé'];
    const text = fc.array(fc.constantFrom(...words), { minLength: 1, maxLength: 12 }).map((list) => list.join(' '));
    const step = fc.constantFrom('yes', 'no', 'later', 'again', 'next', 'back', 'undo', 'open', 'put off', 'show', 'worker');
    await fc.assert(
      fc.asyncProperty(text, fc.array(step, { maxLength: 25 }), async (inTexts, steps) => {
        const names = new Map([['Lagos', yes('Lagos')]]);
        const project = signal(projectWith([source('a', inTexts)], { decisions: names, review: { ...projectWith().review, autoAccept: false } }));
        const undone: Project[] = [];
        let gate = deferred();
        const review: Review = new Review(() => project.value, () => next.isLatest());
        const next = live(
          () => ({ about: project.value, which: review.which.value, skip: review.passed.value }),
          async ({ about, which, skip }) => {
            await gate.promise;
            return nextCards(about, view(about), which, skip, 2);
          },
        );
        const stop = effect(() => {
          const answer = next.value.value;
          untracked(() => answer?.which === review.which.value && review.receive(answer.cards));
        });
        const work = async () => {
          gate.resolve();
          await settle();
          gate = deferred();
        };
        const left = () => nextCards(project.value, view(project.value), review.which.value, review.passed.value, 1).left;
        for (const each of [...steps, 'worker', 'worker']) {
          const asked = review.current.value;
          const wasDone = review.isDone.value;
          if (each === 'worker') await work();
          else if (each === 'next' || (each === 'again' && !answerOn(project.value, asked ?? card('x')))) review.next();
          else if (each === 'back') review.back();
          else if (each === 'open') review.start('open');
          else if (each === 'put off') review.start('later');
          else if (each === 'show') review.show(card(words[steps.length % words.length]!));
          else if (each === 'undo') {
            const before = project.value;
            project.value = undone.pop() ?? before;
            review.follow(before, project.value);
          } else if (asked) {
            batch(() => {
              const now = project.value;
              const verdict = each === 'again' ? answerOn(now, asked)!.verdict : (each as Verdict);
              if (answerOn(now, asked)?.verdict !== verdict) {
                undone.push(now);
                project.value = apply(now, deciding(now, [asked], { verdict }));
              }
              review.next();
            });
          }
          // Words that come back later do not take the end away.
          if (review.isDone.value && !wasDone) expect(left()).toBe(0);
        }
        const isAtRest = Boolean(review.current.value) || review.isDone.value;
        stop();
        next.stop();
        expect(isAtRest).toBe(true);
      }),
      { numRuns: 300 },
    );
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

  it('asks only once about a word that would have come anyway', () => {
    const { review, shown } = begin();
    review.show(card('c'));
    const asked = [];
    // The worker may take a while to leave it out of the next cards.
    while (review.current.value) {
      asked.push(shown());
      review.next();
    }
    expect(asked).toEqual(['c', 'a', 'b', 'd']);
  });
});
