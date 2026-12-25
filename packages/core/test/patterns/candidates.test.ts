import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { BULK_SCORE, bulkAdvice, findCandidates, prepareIndex, rowsToCheck } from '../../src/patterns/index.ts';
import type { Decision, PatternCandidate, WordState } from '../../src/types.ts';
import { seededRandom } from '../../src/util.ts';
import { lexiconOf, no, prefix, teach, yes } from './helpers.ts';

/** Turkish nouns by the vowel their endings follow, with the endings that can be written down in one line. */
const FRONT = 'ev göl köy gün el göz diş deniz kedi şehir çiçek ders'.split(' ');
const BACK = 'okul yol kapı masa oda araba kuş yıl akşam orman baba bulut'.split(' ');
const TURKISH = [
  ...FRONT.map((w) => `${w} ${w} ${w} ${w}ler ${w}ler ${w}de ${w}den`),
  ...BACK.map((w) => `${w} ${w} ${w} ${w}lar ${w}lar ${w}da ${w}dan`),
  // Look like pairs, but are not: take and six, take and red cheek, horse and father, this and ice.
  'al altı alda at ata bu buz ki kim o on ne nem ak akı',
].join(' ');

const words = (candidates: PatternCandidate[]): string[] => candidates.map((c) => c.word);

describe('findCandidates', () => {
  const lexicon = lexiconOf(TURKISH);

  test('finds the words that behave like the example, and only those', () => {
    const front = findCandidates(teach('ev', ['evler', 'evde', 'evden']), lexicon);
    expect(words(front).toSorted()).toEqual(FRONT.filter((w) => w !== 'ev').toSorted());
    const back = findCandidates(teach('okul', ['okullar', 'okulda', 'okuldan']), lexicon);
    // al/alda and o/oda are accidents. They cannot be ruled out, but they come last and by far.
    expect(words(back).slice(0, -2).toSorted()).toEqual(BACK.filter((w) => w !== 'okul').toSorted());
    expect(back.slice(0, -2).every((c) => c.score > 0.9)).toBe(true);
    expect(back.slice(-2)).toMatchObject([{ word: 'al', seen: ['alda'] }, { word: 'o', seen: ['oda'] }]);
    expect(back.at(-2)!.score).toBeLessThan(0.3);
  });

  test('says what was seen and what is only expected', () => {
    const lex = lexiconOf(TURKISH.replaceAll('göller', '').replaceAll('gölden', ''));
    const göl = findCandidates(teach('ev', ['evler', 'evde', 'evden']), lex).find((c) => c.word === 'göl');
    expect(göl).toMatchObject({ seen: ['gölde'], forms: ['göller', 'gölde', 'gölden'] });
  });

  test('göl goes with ev, not with kitap', () => {
    const like = (base: string, form: string) => findCandidates(teach(base, [form]), lexiconOf(`${TURKISH} kitap kitaplar`));
    const withEv = like('ev', 'evler');
    expect(words(withEv).toSorted()).toEqual(FRONT.filter((w) => w !== 'ev').toSorted());
    expect(withEv.find((c) => c.word === 'göl')!.score).toBeGreaterThan(BULK_SCORE);
    expect(words(like('kitap', 'kitaplar')).toSorted()).toEqual(BACK.toSorted());
  });

  test('learns vowel harmony from the answers when the text has no example of it', () => {
    // Not one plural in the text: only the user can say which words take -ler.
    const lex = lexiconOf([...FRONT, ...BACK].map((w) => `${w} ${w} ${w}ki ${w}ki`).join(' '));
    const plural = 0;
    const answers = [
      ...['göl', 'gün', 'diş', 'kedi'].map((w) => yes(w)),
      ...['okul', 'kapı', 'oda', 'kuş', 'yıl'].map((w) => yes(w, [plural])),
    ];
    const frontToBack = (members: typeof answers) => {
      const found = findCandidates(teach('ev', ['evler', 'evki'], members), lex);
      const mean = (list: string[]) => {
        const scores = found.filter((c) => list.includes(c.word)).map((c) => c.score);
        return scores.reduce((sum, score) => sum + score, 0) / scores.length;
      };
      return mean(FRONT) / mean(BACK);
    };
    expect(frontToBack([])).toBeGreaterThan(0.95);
    expect(frontToBack([])).toBeLessThan(1.05);
    expect(frontToBack(answers)).toBeGreaterThan(1.3);
  });

  test('words accepted without looking are gone, but change nothing for the others', () => {
    const lex = lexiconOf([...FRONT, ...BACK].map((w) => `${w} ${w} ${w}ki ${w}ki`).join(' '));
    const looked = ['göl', 'gün', 'diş', 'kedi', 'okul', 'kapı'].map((w) => yes(w));
    const others = (members: typeof looked) =>
      findCandidates(teach('ev', ['evler', 'evki'], members), lex).filter((c) => looked.every(({ word }) => word !== c.word));
    const unseen = looked.map((member) => ({ ...member, via: 'bulk' as const }));
    expect(findCandidates(teach('ev', ['evler', 'evki'], unseen), lex)).toEqual(others([]));
    expect(others(looked)).not.toEqual(others([]));
  });

  test('leaves out words that were answered or rejected, and does not count rejected forms', () => {
    const pattern = teach('ev', ['evler', 'evde', 'evden'], [yes('göl'), no('köy')]);
    const states = lexicon.entries.map((e): WordState => (e.key === 'gün' || e.key === 'elde' ? 'no' : 'open'));
    const found = findCandidates(pattern, lexicon, { states });
    for (const gone of ['ev', 'göl', 'köy', 'gün']) expect(words(found)).not.toContain(gone);
    expect(found.find((c) => c.word === 'el')!.seen).toEqual(['eller', 'elden']);
  });

  test('shows no forms that somebody refused, also those that are in no text', () => {
    const pattern = teach('ev', ['evler', 'evde', 'evden']);
    const refused: Decision[] = [{ word: 'elde', verdict: 'no' }, { word: 'Günden', verdict: 'no' }];
    const found = findCandidates(pattern, lexicon, { decisions: new Map(refused.map((decision) => [decision.word, decision])) });
    const formsOf = (word: string) => found.find((c) => c.word === word)!.forms;
    expect([formsOf('el'), formsOf('gün')]).toEqual([['eller', null, 'elden'], ['günler', 'günde', null]]);
  });

  test('a form of a better candidate ranks lower as a word of its own', () => {
    // evlerde is evler + de, but evler itself is only a form of ev.
    const lex = lexiconOf(`${TURKISH} ${FRONT.map((w) => `${w}lerde ${w}lerden`).join(' ')}`);
    const found = words(findCandidates(teach('şey', ['şeyler', 'şeyde', 'şeyden']), lex));
    expect(found.slice(0, FRONT.length).toSorted()).toEqual(FRONT.toSorted());
    expect(found).toContain('evler');
  });

  test('works at the front of words: Welsh soft mutation', () => {
    const text = 'cath gath ci gi car gar coeden goeden cadair gadair pen ben plant blant tad dad tref dref llaw law gwaith';
    const found = findCandidates(teach('cath', ['gath']), lexiconOf(text, 'cy'));
    expect(words(found).toSorted()).toEqual(['cadair', 'car', 'ci', 'coeden']);
    expect(found[0]!.forms[0]).toMatch(/^g/);
  });

  test('pairs i with İ and ı with I in Turkic languages', () => {
    const text = 'İzmir İzmirli Iğdır Iğdırlı İstanbul İstanbullu şimdi İzmir İzmirli ve Iğdır Iğdırlı';
    const lex = lexiconOf(text);
    expect(words(findCandidates(teach('Ankara', ['Ankaralı']), lex, { casing: 'turkic' }))).toEqual(['Iğdır']);
    expect(words(findCandidates(teach('Kilis', ['Kilisli']), lex, { casing: 'turkic' }))).toEqual(['İzmir']);
  });

  test('finds an answered name again under the rules of its language', () => {
    // Lower-casing Iğdır the English way gives "iğdır", which is not in the word list, and it would be asked twice.
    const lex = lexiconOf('Iğdır Iğdırlı Isparta Ispartalı Muğla Muğlalı');
    const pattern = teach('Ankara', ['Ankaralı'], [yes('Iğdır')]);
    expect(words(findCandidates(pattern, lex, { casing: 'turkic' })).toSorted()).toEqual(['Isparta', 'Muğla']);
  });

  test('keeps the capital of names in their forms, and prefers words written like the example', () => {
    const lower = 'tala kesta riva dosha gosta murta'.split(' ');
    const names = 'Sorema Lumara Kabuka Tomala Belusa Ruka'.split(' ');
    const text = [...lower.map((w) => `${w} ${w}no ${w}ka`), ...names.map((w) => `x ${w} x ${w}ka`)].join(' ');
    const found = findCandidates(teach('vashka', ['vashkano', 'vashkaka']), lexiconOf(text, 'mis'));
    expect(words(found).slice(0, 6).toSorted()).toEqual(lower.toSorted());
    expect(found.find((c) => c.word === 'Ruka')!.forms).toEqual(['Rukano', 'Rukaka']);
  });

  test('gives null for forms a word cannot have', () => {
    const text = 'hablar hablo hablado cantar canto cantado comer como comido vivir vivo luna lunado';
    const found = findCandidates(teach('cantar', ['canto', 'cantado']), lexiconOf(text, 'es'));
    expect(words(found)).toEqual(['hablar']);
    const mixed = findCandidates(teach('cantar', ['canto', 'cantares']), lexiconOf(`${text} soles sol comeres`, 'es'));
    expect(mixed.find((c) => c.word === 'sol')).toMatchObject({ seen: ['soles'], forms: [null, 'soles'] });
  });

  test('has nothing to say about an empty text or a pattern without rules', () => {
    expect(findCandidates(teach('ev', ['evler']), lexiconOf(''))).toEqual([]);
    expect(findCandidates(teach('ev', []), lexicon)).toEqual([]);
    expect(findCandidates(teach('zzz', ['zzzqqq']), lexicon)).toEqual([]);
  });

  test('is sorted, stays between 0 and 1, and respects the limit', () => {
    const pattern = teach('ev', ['evler', 'evde', 'evden']);
    const all = findCandidates(pattern, lexicon);
    const scores = all.map((c) => c.score);
    expect(scores).toEqual(scores.toSorted((a, b) => b - a));
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...scores)).toBeLessThanOrEqual(1);
    // The last digits of a logarithm depend on the machine, so they must not reach the order or a file.
    expect(scores).toEqual(scores.map((score) => Number(score.toFixed(4))));
    expect(findCandidates(pattern, lexicon, { limit: 3 })).toEqual(all.slice(0, 3));
  });
});

describe('whatever the text', () => {
  const piece = fc.constantFrom('a', 'b', 'e', 'ı', 'i', 'ẹ́', 'ab', 'ler', 'de', "'", 'क', 'ा', '𞤶', '𞤫', '\u200c');
  const word = fc.array(piece, { minLength: 1, maxLength: 5 }).map((parts) => parts.join(''));
  const text = fc.array(word, { minLength: 0, maxLength: 60 }).map((list) => list.join(' '));

  test('every candidate is in the text with at least one other form, and never crashes', () => {
    return fc.assert(
      fc.property(text, word, fc.array(word, { maxLength: 4 }), (given, base, forms) => {
        const lex = lexiconOf(given);
        const known = new Set(lex.entries.map((e) => e.key));
        for (const candidate of findCandidates(teach(base, forms), lex, { casing: 'turkic' })) {
          expect(known).toContain(candidate.word.toLocaleLowerCase('tr'));
          expect(candidate.seen.length).toBeGreaterThan(0);
          for (const form of candidate.seen) {
            expect(candidate.forms).toContain(form);
            expect(known).toContain(form.toLocaleLowerCase('tr'));
          }
          expect(candidate.score).toBeGreaterThanOrEqual(0);
          expect(candidate.score).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: 300 },
    );
  });

  test('the order of the text does not matter', () => {
    const list = TURKISH.split(' ');
    return fc.assert(
      fc.property(fc.integer(), (seed) => {
        const random = seededRandom(seed);
        const shuffled = list
          .map((w) => ({ w, key: random() }))
          .sort((a, b) => a.key - b.key)
          .map(({ w }) => w)
          .join(' ');
        const pattern = teach('ev', ['evler', 'evde'], [yes('göl'), no('ders')]);
        expect(findCandidates(pattern, lexiconOf(shuffled))).toEqual(findCandidates(pattern, lexiconOf(TURKISH)));
      }),
      { numRuns: 20 },
    );
  });
});

describe('bulkAdvice', () => {
  const rows = (count: number, score: number, name = 'w'): PatternCandidate[] =>
    Array.from({ length: count }, (_, i) => ({ word: `${name}${i}`, seen: [], forms: [], score }));
  const answered = (right: number, wrong: number) => ({
    members: [
      ...Array.from({ length: right }, (_, i) => yes(`r${i}`)),
      ...Array.from({ length: wrong }, (_, i) => no(`n${i}`)),
    ],
  });

  test('needs 12 answers', () => {
    expect(bulkAdvice(answered(11, 0), rows(5, 0.9))).toBeNull();
    expect(bulkAdvice(answered(12, 0), rows(5, 0.9))).toMatchObject({ checked: 12, right: 12 });
  });

  test('needs nine in ten to be right', () => {
    expect(bulkAdvice(answered(17, 2), rows(5, 0.9))).toBeNull();
    expect(bulkAdvice(answered(18, 2), rows(5, 0.9))).toMatchObject({ checked: 20, right: 18 });
  });

  test('a word with a wrong form is not right', () => {
    const { members } = answered(12, 0);
    const mixed = { members: [...members, yes('x', [0]), yes('y', [1])] };
    expect(bulkAdvice(mixed, rows(5, 0.9))).toBeNull();
  });

  test('words accepted in bulk are no evidence for more bulk', () => {
    const members = Array.from({ length: 40 }, (_, i) => ({ ...yes(`b${i}`), via: 'bulk' as const }));
    expect(bulkAdvice({ members: [...members, ...answered(11, 0).members] }, rows(5, 0.9))).toBeNull();
  });

  test('offers only the likely words that are not answered yet', () => {
    const candidates = [...rows(2, 0.95, 'good'), ...rows(1, 0.9, 'r'), ...rows(1, 0.8, 'fair'), ...rows(3, 0.79, 'weak')];
    expect(bulkAdvice(answered(12, 0), candidates)).toEqual({
      checked: 12,
      right: 12,
      words: ['good0', 'good1', 'fair0'],
    });
    expect(bulkAdvice(answered(12, 0), rows(5, 0.79))).toBeNull();
  });
});

describe('rowsToCheck', () => {
  const list = [0.99, 0.98, 0.97, 0.7, 0.45, 0.41, 0.2, 0.1].map(
    (score, i): PatternCandidate => ({ word: `w${i}`, seen: [], forms: [], score }),
  );

  test('mixes the best rows with those that teach the most', () => {
    expect(words(rowsToCheck(list, 4))).toEqual(['w0', 'w5', 'w1', 'w4']);
  });

  test('never repeats a row and never runs out', () => {
    expect(words(rowsToCheck(list, 100)).toSorted()).toEqual(words(list).toSorted());
    expect(rowsToCheck([], 4)).toEqual([]);
  });
});

test('100,000 distinct words take no more than moments', () => {
  const random = seededRandom(5);
  const pick = (letters: string) => letters[Math.floor(random() * letters.length)]!;
  const endings = ['', '', 'lar', 'da', 'dan', 'ı', 'ın', 'larda', 'a', 'lara', 'ım', 'lı'];
  const known = new Set<string>();
  while (known.size < 100_000) {
    let stem = '';
    for (let i = 0; i < 2 + random() * 2; i++) stem += pick('bcçdfgğhklmnprsştvyz') + pick('aıou');
    for (const ending of endings) if (random() < 0.5) known.add(stem + ending);
  }
  const lexicon = lexiconOf([...known].slice(0, 100_000).join(' '));
  expect(lexicon.entries.length).toBeGreaterThan(99_000);
  const start = performance.now();
  prepareIndex(lexicon);
  const prepared = performance.now();
  const found = findCandidates(teach('okula', ['okulalar', 'okulada', 'okuladan', 'okulaı', 'okulaa']), lexicon);
  const end = performance.now();
  expect(found.length).toBeGreaterThan(5000);
  // About 300 ms and 200 ms on an idle machine. The bounds only have to catch something growing out of hand.
  expect(prepared - start).toBeLessThan(5000);
  expect(end - prepared).toBeLessThan(3000);
});

test('a prefix from a file with capitals still matches', () => {
  const pattern = { ...teach('x', []), ops: [prefix('NE')] };
  expect(words(findCandidates(pattern, lexiconOf('mira nemira dora nedora', 'mis')))).toEqual(['dora', 'mira']);
});
