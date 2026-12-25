import { describe, expect, test } from 'vitest';
import { readTreebank, wordFamilies } from '../src/treebank.ts';

const token = (id: string, form: string, lemma: string, kind: string, features = '_'): string => [id, form, lemma, kind, '_', features, '0', 'root', '_', '_'].join('\t');

const conllu = [
  '# newdoc id = one',
  '# sent_id = 1',
  '# text = Talu rimon, cap.',
  token('1', 'Talu', 'talu', 'NOUN'),
  token('2-3', 'rimon', '_', '_'),
  token('2', 'rim', 'rima', 'VERB', 'Mood=Ind|Typo=Yes'),
  token('3', 'on', 'on', 'PRON'),
  token('4', ',', ',', 'PUNCT'),
  token('4.1', 'missing', 'missing', 'VERB', 'Typo=Yes'),
  token('5', 'cap', 'kap', 'NOUN', 'Typo=Yes'),
  token('6', '.', '.', 'PUNCT'),
  '',
  '# newdoc id = two',
  '# newpar',
  '# text =  Talur. ',
  token('1', 'Talur', 'talu', 'NOUN', 'NotTypo=Yes'),
  token('2', '.', '.', 'PUNCT'),
  '',
];

describe('readTreebank', () => {
  test.each([['\n'], ['\r\n']])('takes the sentences as written, with their documents', (lineEnd) => {
    const { sentences, documents } = readTreebank(conllu.join(lineEnd));
    expect(sentences).toEqual([{ text: 'Talu rimon, cap.', document: 0 }, { text: 'Talur.', document: 1 }]);
    expect(documents).toBe(2);
  });

  test('finds words marked as mistakes, as they were written and not as the grammar divides them', () => {
    expect(readTreebank(conllu.join('\n')).misspelled).toEqual(['rimon', 'cap']);
  });

  test('knows when a treebank does not mark documents', () => {
    const { sentences, documents } = readTreebank('# text = A b.\n\n# text = C d.\n');
    expect(documents).toBe(0);
    expect(sentences.map(({ document }) => document)).toEqual([0, 0]);
  });
});

test('wordFamilies puts written words under their dictionary form', () => {
  const families = wordFamilies([...conllu, ...conllu].join('\n'), 'NOUN');
  expect([...families].map(([lemma, forms]) => [lemma, [...forms]])).toEqual([['talu', [['Talu', 2], ['Talur', 2]]], ['kap', [['cap', 2]]]]);
  expect([...wordFamilies(conllu.join('\n'), 'VERB').get('rima')!.keys()]).toEqual(['rimon']);
});
