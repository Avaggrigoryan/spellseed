import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyOp, describeOp, suggestEndings } from '../../src/patterns/index.ts';
import type { EndingSuggestion, WordState } from '../../src/types.ts';
import { lexiconOf, teach } from './helpers.ts';

const shorts = (found: EndingSuggestion[]): string[] => found.map((s) => describeOp(s.op).short);

/** Nouns that end in many different ways, so that endings can be told from accidents. */
const FRONT = `ev göl köy gün el göz diş deniz kedi şehir çiçek ders süt ekmek gemi köprü öğretmen kardeş yemek resim
  bilgi müzik ülke düğün kelime cevap defter kilim nehir tepe`.split(/\s+/);
const BACK = `okul yol kapı masa oda araba kuş yıl akşam orman baba bulut kitap ağaç balık sokak pazar tarla toprak
  yaprak çocuk hayvan sabah koyun tavuk bardak kaşık tabak ışık arkadaş`.split(/\s+/);

describe('suggestEndings', () => {
  const front = FRONT.filter((w) => w !== 'cevap');
  const text = [
    ...front.flatMap((w) => [w, w, `${w}ler`, `${w}de`]),
    ...BACK.flatMap((w) => [w, w, `${w}lar`, `${w}da`]),
  ].join(' ');
  const lexicon = lexiconOf(text);
  const open = lexicon.entries.map((): WordState => 'open');

  test('finds the endings of a language nobody described, in both vowel classes', () => {
    const found = suggestEndings(lexicon, open);
    expect(shorts(found).toSorted()).toEqual(['-da', '-de', '-lar', '-ler']);
    const plural = found.find((s) => s.op.suf.add === 'ler')!;
    expect(plural.pairs).toBe(front.length);
    expect(plural.examples).toHaveLength(6);
    for (const { base, form } of [...plural.examples, ...plural.doubtful]) {
      expect(front).toContain(base);
      expect(form).toBe(`${base}ler`);
    }
  });

  test('does not offer again what a pattern already has', () => {
    const found = suggestEndings(lexicon, open, { patterns: [teach('ev', ['evler']), teach('okul', ['okulda'])] });
    expect(shorts(found).toSorted()).toEqual(['-de', '-lar']);
  });

  test('rejected words are no evidence', () => {
    const states = lexicon.entries.map((e): WordState => (e.key.endsWith('lar') ? 'no' : 'open'));
    expect(shorts(suggestEndings(lexicon, states)).toSorted()).toEqual(['-da', '-de', '-ler']);
  });

  test('respects the limit and the order', () => {
    const all = suggestEndings(lexicon, open);
    expect(all.map((s) => s.score)).toEqual(all.map((s) => s.score).toSorted((a, b) => b - a));
    expect(suggestEndings(lexicon, open, { limit: 2 })).toEqual(all.slice(0, 2));
  });

  test('two endings in a row come after the endings they are made of', () => {
    const stacked = lexiconOf(front.flatMap((w) => [w, w, `${w}ler`, `${w}de`, `${w}lerde`]).join(' '));
    const found = suggestEndings(stacked, []);
    const score = (short: string) => found.find((s) => describeOp(s.op).short === short)!.score;
    expect(shorts(found)).toEqual(expect.arrayContaining(['-ler', '-de', '-lerde']));
    // Every noun has all three, so only what they are made of tells them apart.
    expect(score('-lerde')).toBeLessThan(0.75 * score('-ler'));
  });

  test('finds beginnings', () => {
    const verbs = `meet teken lezen koop bouw maak werk speel hoor volg zoek vraag wacht dans kijk leer reken fiets
      schaats klim stuur draai roep`.split(/\s+/);
    const lex = lexiconOf(verbs.map((w) => `${w} ge${w}`).join(' '), 'nl');
    expect(shorts(suggestEndings(lex, []))).toEqual(['ge-']);
  });

  test('finds endings that replace each other when the stem alone is no word', () => {
    const stems = `habl cant bail trabaj camin nad salt grit llor viaj compr llev mir escuch estudi cocin dibuj limpi
      busc esper tom us pas dej entr`.split(/\s+/);
    // Everyday words that are one letter apart by accident: what a swap looks like when it means nothing.
    const accidents = `casa caso cama capa cara cada carta carne carro mesa meta metro pato pata pasta pasto palo pala
      luna lupa lucha gato gata gafa ropa rosa roca rojo rota mano mapa masa mala malo foto foca forma forro vaso vaca
      vela vena verde verbo boca bola bota bote peso pesa pena perro perla toro todo toma torre torta`;
    const lex = lexiconOf(`${stems.map((s) => `${s}ar ${s}ar ${s}ar ${s}o ${s}as`).join(' ')} ${accidents}`, 'es');
    const found = suggestEndings(lex, []);
    const present = found.find((s) => s.op.suf.add === 'o')!;
    expect(present?.op.suf).toEqual({ strip: 'ar', add: 'o' });
    expect(applyOp('ganar', present.op)).toBe('gano');
  });

  test('has nothing to suggest when words share no endings', () => {
    expect(suggestEndings(lexiconOf(''), [])).toEqual([]);
    expect(suggestEndings(lexiconOf('ev göl masa kitap şehir ağaç'), [])).toEqual([]);
  });

  test('every example really is a pair of words from the text, whatever the text', () => {
    const word = fc.stringMatching(/^[abkı]{1,4}(lar|da|ẹ́|𞤶)?$/);
    return fc.assert(
      fc.property(fc.array(word, { maxLength: 150 }), (list) => {
        const lex = lexiconOf(list.join(' '));
        const known = new Set(lex.entries.map((e) => e.word));
        for (const { op, examples, doubtful, pairs } of suggestEndings(lex, [])) {
          expect(pairs).toBeGreaterThanOrEqual(examples.length + doubtful.length);
          for (const { base, form } of [...examples, ...doubtful]) {
            expect(applyOp(base, op)).toBe(form);
            expect(known).toContain(base);
            expect(known).toContain(form);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});
