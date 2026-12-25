import type { Decision } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { deciding } from '../src/screens/project/words/answers.ts';
import { applyChange } from '../src/state/change.ts';
import { createViews } from '../src/worker/view.ts';
import { cardFor, cardOf, nextCards, sentenceAround } from '../src/worker/word-cards.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const view = createViews();

function around(text: string, word: string) {
  const start = text.indexOf(word);
  return sentenceAround(text, { start, end: start + word.length });
}

describe('the sentence around a word', () => {
  it('ends with the sentence, whatever sign the script ends it with', () => {
    expect(around('Mo rí ọmọ. Ó lọ sí ilé “lónìí”. Ó dára.', 'ilé')).toEqual({ before: 'Ó lọ sí ', word: 'ilé', after: ' “lónìí”.' });
    expect(around('یەک دوو۔ سێ چوار؟ پێنج', 'چوار')).toEqual({ before: 'سێ ', word: 'چوار', after: '؟' });
    expect(around('एक दो। तीन चार। पाँच', 'तीन')).toEqual({ before: '', word: 'तीन', after: ' चार।' });
    expect(around('ሰላም ነው። ቤት ትልቅ ነው።', 'ቤት')).toEqual({ before: '', word: 'ቤት', after: ' ትልቅ ነው።' });
  });

  it('does not take a dot inside a number or a line of a song for something else', () => {
    expect(around('Ó san 3.50 náírà fún ìwé náà', 'ìwé')).toMatchObject({ before: 'Ó san 3.50 náírà fún ' });
    expect(around('ọ̀kan\nèjì ẹ̀ta\nẹ̀rin', 'èjì')).toEqual({ before: '', word: 'èjì', after: ' ẹ̀ta' });
  });

  it('is cut between words when it is long, and says so', () => {
    const long = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ');
    const { before, after } = around(long, 'word30');
    expect(before).toMatch(/^… word\d+ .* $/);
    expect(after).toMatch(/^ .* word\d+ …$/);
    expect(before.length).toBeLessThan(130);
  });
});

describe('the card of a word', () => {
  const project = projectWith([source('a', 'ọmọ kan lọ. ọmọ kan lọ. Ọmọ méjì dé.'), source('b', 'Ama rí ọmọ. Bẹ́ẹ̀ ni Ama ṣe.')]);

  it('says how often and in how many texts, and shows each sentence once', () => {
    const card = cardFor(project, view(project), 'ọmọ');
    expect(card).toMatchObject({ word: 'ọmọ', count: 4, sources: 2 });
    expect(card.sentences[0]).toEqual({ source: 'Text a', before: '', word: 'ọmọ', after: ' kan lọ.' });
    expect(card.sentences).toHaveLength(new Set(card.sentences.map(({ before, after }) => before + after)).size);
    expect(card.sentences.map(({ source: title }) => title)).toContain('Text b');
    expect(card.otherCase).toBeUndefined();
  });

  it('is found by any spelling of its capitals, and offers small letters for what may be a name', () => {
    expect(cardFor(project, view(project), 'AMA')).toMatchObject({ word: 'Ama', otherCase: 'ama' });
  });

  it('exists for a word that is in no text', () => {
    const more = { ...project, decisions: new Map([['ọkọ̀', yes('ọkọ̀')]]) };
    expect(cardFor(more, view(more), 'ọkọ̀')).toEqual({
      word: 'ọkọ̀', settling: ['ọkọ̀'], count: 0, sources: 0, standing: 'yes', reasons: [], sentences: [],
    });
    expect(cardFor(more, view(more), 'bàtà').standing).toBe('open');
  });

  it('exists for a name that is in, while the texts mostly have it in small letters', () => {
    const texts = [source('a', 'Mo dé kano. Ó wà ní kano. Kano tóbi.')];
    const named = projectWith(texts, { decisions: new Map([['Kano', yes('Kano')], ['kano', no('kano')]]) });
    expect(cardFor(named, view(named), 'Kano')).toMatchObject({
      word: 'Kano', count: 1, standing: 'yes', sentences: [{ before: '', word: 'Kano', after: ' tóbi.' }],
    });
    expect(cardFor(named, view(named), 'kano')).toMatchObject({ word: 'kano', count: 3, standing: 'no' });
    // Without a yes to the name there is only one word.
    const plain = projectWith(texts);
    expect(cardFor(plain, view(plain), 'Kano')).toMatchObject({ word: 'kano', count: 3 });
  });

  it('of a row stays that of its own word, whatever becomes of the answer', () => {
    const texts = [source('a', 'Mo dé kano. Ó wà ní kano. Kano tóbi.')];
    for (const decisions of [new Map([['Kano', yes('Kano')]]), new Map([['Kano', no('Kano')]]), new Map<string, Decision>()]) {
      const now = projectWith(texts, { decisions, review: { ...projectWith().review, autoAccept: false } });
      const row = cardFor(now, view(now), 'Kano', true);
      expect(row).toMatchObject({ word: 'Kano', count: 1, standing: decisions.get('Kano')?.verdict ?? 'open' });
      expect(cardFor(now, view(now), 'kano', true)).toEqual(cardFor(now, view(now), 'kano'));
      // A yes is one to the name again, and not to the word in small letters.
      const again = applyChange(now, { decisions: deciding(now, [row], { verdict: 'yes' }) }).project;
      expect([...again.decisions.keys()]).toEqual(['Kano']);
      expect(cardFor(again, view(again), 'kano', true)).toMatchObject({ word: 'kano', count: 3, standing: 'open' });
    }
  });

  it('shows where the texts have such a name, wherever that is', () => {
    const sentencesOf = (word: string, ...texts: string[]) => {
      const named = projectWith(texts.map((text, index) => source('abc'[index]!, text)), { decisions: new Map([[word, yes(word)]]) });
      const { count, sentences } = cardFor(named, view(named), word);
      return [count, ...sentences.map(({ source: title, before, word: found, after }) => `${title}: ${before}[${found}]${after}`)];
    };
    const small = 'Mo dé kano. Ó wà ní kano. Ilé kano ni. Kí ni kano?';
    expect(sentencesOf('Kano', `${small} Nígbà náà Kano tóbi.`)).toEqual([1, 'Text a: Nígbà náà [Kano] tóbi.']);
    // As the texts write it, and not where it is only a part of another word.
    expect(sentencesOf("N'Djamena", 'n’djamena n’djamena n’djamena\nN’Djamenas dé', 'Ó wà ní N’Djamena.')).toEqual([1, 'Text b: Ó wà ní [N’Djamena].']);
    expect(sentencesOf('Kano', `${small} ${small}`, 'Kano kan. Kano méjì.\nKano mẹ́ta. Kano mẹ́rin.')).toEqual([
      4, 'Text b: [Kano] kan.', 'Text b: [Kano] méjì.', 'Text b: [Kano] mẹ́ta.',
    ]);
    expect(sentencesOf('KaNo', small)).toEqual([0]);
  });
});

describe('the next cards', () => {
  const project = projectWith([source('a', 'aja aja ẹran ẹran ilẹ̀ omi iná')]);

  it('come in the order of the queue without those passed by', () => {
    const { cards, open, later, left } = nextCards(project, view(project), 'open', ['AJA'], 2);
    expect(cards.map(({ word }) => word)).toEqual(['ẹran', 'ilẹ̀']);
    expect([open, later, left]).toEqual([5, 0, 4]);
  });

  it('tell what share of the running text they cover', () => {
    expect(nextCards(project, view(project), 'open', [], 1).next).toEqual({ answers: 5, share: 1 });
    const decided = { ...project, decisions: new Map([['aja', yes('aja')], ['ẹran', { word: 'ẹran', verdict: 'later' as const }]]) };
    expect(nextCards(decided, view(decided), 'open', [], 1).next).toEqual({ answers: 3, share: 3 / 7 });
    expect(nextCards(decided, view(decided), 'later', [], 5)).toMatchObject({ which: 'later', open: 3, later: 1, next: { answers: 1, share: 2 / 7 } });
  });
});

it('finds the undecided words with the same odd letters', () => {
  const project = projectWith([source('a', 'qalo qami qaro wara'), source('b', 'qaro')]);
  const cardIn = (about: typeof project) => {
    const known = view(about);
    const id = known.lexicon.byKey.get('qalo')!;
    const suspicions = known.suspicions.with(id, { score: 1, reasons: [{ kind: 'odd-letters', letters: 'q' }] });
    return cardOf(about, { ...known, suspicions }, id);
  };
  const { similar } = cardIn(project);
  expect(similar?.letters).toBe('q');
  expect(similar?.words.toSorted((one, other) => one.word.localeCompare(other.word))).toEqual([
    { word: 'qami', settling: ['qami'], count: 1, standing: 'open' },
    { word: 'qaro', settling: ['qaro'], count: 2, standing: 'open' },
  ]);
  expect(cardIn({ ...project, decisions: new Map([['qami', no('qami')], ['qaro', no('qaro')]]) })).not.toHaveProperty('similar');
  // One word alone is not worth a question about many.
  expect(cardIn({ ...project, decisions: new Map([['qami', no('qami')]]) })).not.toHaveProperty('similar');
});
