import { describe, expect, it } from 'vitest';
import { createViews } from '../src/worker/view.ts';
import { cardFor, nextCards, sentenceAround, similarTo } from '../src/worker/word-cards.ts';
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
    expect(cardFor(more, view(more), 'ọkọ̀')).toEqual({ word: 'ọkọ̀', count: 0, sources: 0, standing: 'yes', reasons: [], sentences: [] });
    expect(cardFor(more, view(more), 'bàtà').standing).toBe('open');
  });
});

describe('the next cards', () => {
  const project = projectWith([source('a', 'aja aja ẹran ẹran ilẹ̀ omi iná')]);

  it('come in the order of the queue without those passed by', () => {
    const { cards, open, later } = nextCards(project, view(project), 'open', ['AJA'], 2);
    expect(cards.map(({ word }) => word)).toEqual(['ẹran', 'ilẹ̀']);
    expect([open, later]).toEqual([5, 0]);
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
  const withOdd = (about: typeof project) => {
    const known = view(about);
    const id = known.lexicon.byKey.get('qalo')!;
    return { ...known, suspicions: known.suspicions.with(id, { score: 1, reasons: [{ kind: 'odd-letters', letters: 'q' }] }) };
  };
  expect(similarTo(project, withOdd(project), 'qalo')).toEqual({
    letters: 'q', words: expect.toSatisfy((words) => words.length === 2) as unknown,
  });
  expect(similarTo(project, withOdd(project), 'Qalo')?.words).toContainEqual({ word: 'qaro', count: 2, standing: 'open' });
  const refused = { ...project, decisions: new Map([['qami', no('qami')], ['qaro', no('qaro')]]) };
  expect(similarTo(refused, withOdd(refused), 'qalo')).toBeNull();
  expect(similarTo(project, withOdd(project), 'nothere')).toBeNull();
  // One word alone is not worth a question about many.
  const alone = { ...project, decisions: new Map([['qami', no('qami')]]) };
  expect(similarTo(alone, withOdd(alone), 'qalo')).toBeNull();
});
