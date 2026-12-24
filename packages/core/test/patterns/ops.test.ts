import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyOp, deriveOp, derivePattern, describeOp, formsOf, irregularForms } from '../../src/patterns/index.ts';
import type { FormOp } from '../../src/types.ts';
import { both, prefix, suffix } from './helpers.ts';

describe('deriveOp on real languages', () => {
  const cases: [language: string, base: string, form: string, op: FormOp][] = [
    ['Turkish', 'ev', 'evler', suffix('ler')],
    ['Turkish, p becomes b', 'kitap', 'kitabı', suffix('bı', 'p')],
    ['Turkish, dotless i', 'ışık', 'ışığı', suffix('ğı', 'k')],
    ['Hungarian, á for a', 'kutya', 'kutyát', suffix('át', 'a')],
    ['Hungarian verb prefix', 'olvas', 'elolvas', prefix('el')],
    ['Spanish', 'hablar', 'habló', suffix('ó', 'ar')],
    ['Welsh mutation', 'cath', 'gath', prefix('g', 'c')],
    ['Welsh mutation of a digraph', 'pen', 'phen', prefix('ph', 'p')],
    ['Swahili noun class', 'mtoto', 'watoto', prefix('wa', 'm')],
    ['German participle', 'spielt', 'gespielt', prefix('ge')],
    ['Dutch participle', 'werk', 'gewerkt', both('ge', 't')],
    ['Guarani, apostrophe', "ka'a", "ka'akuéra", suffix('kuéra')],
    ['Hawaiian ʻokina', 'aliʻi', 'keʻaliʻi', prefix('keʻ')],
    ['Armenian', 'տուն', 'տունը', suffix('ը')],
    ['Georgian', 'სახლი', 'სახლები', suffix('ები', 'ი')],
    ['Hindi, only the vowel sign changes', 'लड़का', 'लड़के', suffix('े', 'ा')],
    ['Tamil', 'வீடு', 'வீடுகள்', suffix('கள்')],
    ['Persian, zero-width non-joiner', 'کتاب', 'کتاب\u200cها', suffix('\u200cها')],
    ['Hebrew', 'ילד', 'הילד', prefix('ה')],
    ['Amharic', 'ሰው', 'ሰዎች', suffix('ዎች', 'ው')],
    ['Cherokee', 'ᎠᏂᏴᏫ', 'ᎠᏂᏴᏫᏯ', suffix('Ꮿ')],
    ['Fulani in Adlam, beyond the BMP', '𞤷𞤫𞤱𞤼𞤮', '𞤷𞤫𞤱𞤼𞤮𞤶𞤭', suffix('𞤶𞤭')],
  ];

  test.each(cases)('%s: %s → %s', (_, base, form, op) => {
    expect(deriveOp(base, form)).toEqual({ op });
    expect(applyOp(base, op)).toBe(form);
  });

  test('an accent that is a character of its own stays with its letter', () => {
    // Yoruba ẹ́ has no single code point: ẹ plus a combining acute.
    const base = 'ilẹ'.normalize('NFC');
    const form = 'ilẹ́'.normalize('NFC');
    expect(form).toHaveLength(base.length + 1);
    expect(deriveOp(base, form)).toEqual({ op: suffix('ẹ́'.normalize('NFC'), 'ẹ') });
  });

  test('takes the whole base when it is in the form, even if a longer way round exists', () => {
    expect(deriveOp('an', 'banan')).toEqual({ op: prefix('ban') });
    expect(deriveOp('ana', 'anana')).toEqual({ op: suffix('na') });
  });

  test('keeps the beginning when two stretches are equally long', () => {
    expect(deriveOp('mama', 'maxma')).toEqual({ op: suffix('xma', 'ma') });
  });

  test('the same word changes nothing', () => {
    expect(deriveOp('ev', 'ev')).toEqual({ op: suffix('') });
  });
});

describe('irregular forms make no rule', () => {
  test.each([
    ['suppletion', 'go', 'went'],
    ['less than half survives', 'Stadt', 'Städte'],
    ['one shared letter in a longer word', 'mouse', 'mice'],
    ['Indonesian reduplication', 'orang', 'orang-orang'],
    ['reduplication without hyphen', 'wiki', 'wikiwiki'],
    ['nothing given', 'ev', ''],
    ['absurdly long', 'a'.repeat(201), 'a'.repeat(202)],
  ])('%s: %s → %s', (_, base, form) => {
    expect(deriveOp(base, form)).toEqual({ irregular: true });
  });

  test('one shared letter is enough only for bases of one or two letters', () => {
    expect(deriveOp('su', 'saya')).toEqual({ op: suffix('aya', 'u') });
    expect(deriveOp('suk', 'saya')).toEqual({ irregular: true });
  });
});

describe('applyOp', () => {
  test('gives null when the word lacks the letters to take off', () => {
    expect(applyOp('comer', suffix('o', 'ar'))).toBeNull();
    expect(applyOp('comer', prefix('des', 'x'))).toBeNull();
  });

  test('never replaces a word whole', () => {
    expect(applyOp('ar', suffix('o', 'ar'))).toBeNull();
    expect(applyOp('', suffix('ler'))).toBeNull();
  });

  test('does not let the two ends overlap', () => {
    expect(applyOp('aba', { pre: { strip: 'ab', add: '' }, suf: { strip: 'ba', add: 'x' } })).toBeNull();
  });

  test('does not tear an accent off its letter', () => {
    const e = 'ẹ́'.normalize('NFC');
    expect(applyOp(`il${e}`, prefix('x', 'i'))).toBe(`xl${e}`);
    // As plain strings both would match: the accent is the last character, and the word starts with "ẹ".
    expect(applyOp(`il${e}`, suffix('x', '\u0301'))).toBeNull();
    expect(applyOp(`${e}kọ`, prefix('x', 'ẹ'))).toBeNull();
  });
});

describe('derivePattern', () => {
  test('keeps the order, drops doubles and the base itself', () => {
    const pattern = derivePattern(' ev ', ['evler', 'evde ', 'ev', '', 'evler', 'evden']);
    expect(pattern).toEqual({
      name: 'ev',
      example: { base: 'ev', forms: ['evler', 'evde', 'evden'] },
      ops: [suffix('ler'), suffix('de'), suffix('den')],
      members: [{ word: 'ev', verdict: 'yes', except: [] }],
      enabled: true,
    });
  });

  test('treats composed and decomposed typing alike', () => {
    expect(derivePattern('go\u0308l', ['go\u0308ller'])).toEqual(derivePattern('göl', ['göller']));
  });

  test('keeps irregular forms as words, without an op', () => {
    const pattern = derivePattern('child', ['childhood', 'kids', "child's"]);
    expect(pattern.ops).toEqual([suffix('hood'), suffix("'s")]);
    expect(irregularForms(pattern)).toEqual(['kids']);
    expect(formsOf(pattern, 'boy')).toEqual(['boyhood', "boy's"]);
  });

  test('refuses a pasted word list', () => {
    const forms = Array.from({ length: 501 }, (_, i) => `ev${i}`);
    expect(() => derivePattern('ev', forms)).toThrow(RangeError);
    expect(derivePattern('ev', forms.slice(1)).ops).toHaveLength(500);
  });
});

describe('describeOp', () => {
  test.each([
    [suffix('ler'), 'suffix', '-ler'],
    [prefix('un'), 'prefix', 'un-'],
    [both('ge', 't'), 'both', 'ge-…-t'],
    [suffix('o', 'ar'), 'suffix', '-ar → -o'],
    [prefix('g', 'c'), 'prefix', 'c- → g-'],
    [suffix('', 's'), 'suffix', '-s → ∅'],
    [suffix(''), 'same', ''],
  ])('%j is a %s written %s', (op, kind, short) => {
    expect(describeOp(op)).toMatchObject({ kind, short });
  });

  test('takes the example word apart in reading order', () => {
    expect(describeOp(suffix('bı', 'p'), 'kitap').parts).toEqual([
      { role: 'stays', text: 'kita' },
      { role: 'removed', text: 'p' },
      { role: 'added', text: 'bı' },
    ]);
    expect(describeOp(prefix('g', 'c'), 'cath').parts).toEqual([
      { role: 'removed', text: 'c' },
      { role: 'added', text: 'g' },
      { role: 'stays', text: 'ath' },
    ]);
  });
});

describe('for any two words', () => {
  // Letters that go wrong easily: accents of their own, joiners, vowel signs, characters outside the BMP.
  const letter = fc.constantFrom('a', 'b', 'é', 'e', 'ẹ', '\u0301', 'ı', 'i', "'", '-', 'क', 'ा', 'े', '्', '\u200c', '𐐨', '𞤶', 'ש', 'ָ');
  const word = fc.array(letter, { minLength: 1, maxLength: 9 }).map((parts) => parts.join('').normalize('NFC'));

  test('the op turns the base into exactly the form', () => {
    return fc.assert(
      fc.property(word, word, (base, form) => {
        const result = deriveOp(base, form);
        if ('op' in result) expect(applyOp(base, result.op)).toBe(form);
      }),
      { numRuns: 3000 },
    );
  });

  test('a form that contains the base needs nothing taken off', () => {
    return fc.assert(
      fc.property(fc.stringMatching(/^[abcdef]{2,8}$/), fc.stringMatching(/^[gh]{0,3}$/), fc.stringMatching(/^[gh]{0,3}$/), (base, pre, suf) => {
        expect(deriveOp(base, pre + base + suf)).toEqual({ op: both(pre, suf) });
      }),
    );
  });

  test('no op begins or ends inside a letter', () => {
    return fc.assert(
      fc.property(word, word, (base, form) => {
        const result = deriveOp(base, form);
        if (!('op' in result)) return;
        const { pre, suf } = result.op;
        const stem = base.slice(pre.strip.length, base.length - suf.strip.length);
        const accent = /^[\u0301\u05b8\u094d]/;
        if (pre.strip !== '' || pre.add !== '') expect(stem).not.toMatch(accent);
        expect(suf.strip).not.toMatch(accent);
        expect(suf.add).not.toMatch(accent);
      }),
      { numRuns: 3000 },
    );
  });
});
