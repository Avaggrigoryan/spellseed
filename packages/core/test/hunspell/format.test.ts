import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DictionaryError, editHunspell, expandDictionary, parseHunspell } from '../../src/hunspell/index.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((char) => char.charCodeAt(0)) : part)));
const read = (aff: string, dic: string) => parseHunspell(utf8(aff), utf8(dic));

describe('parseHunspell', () => {
  it('reads settings, tables, rules and entries, and remembers their lines', () => {
    const model = read(
      'SET UTF-8\n# note\nTRY abc\nNOSUGGEST !\n\nREP 2\nREP f ph\nREP ^alot$ a_lot\n\nSFX A Y 2\nSFX A y ies/B [^aeiou]y # plural\nSFX A 0 s\nPFX B N 1\nPFX B 0 un .\n',
      '3\nparty/A\nkm\\/h/!B\nold/AB\tpo:adj is:x\nnew po:adj\n\n',
    );
    expect(model.encoding).toBe('UTF-8');
    expect(model.flagStyle).toBe('char');
    expect(Object.fromEntries(model.settings)).toEqual({ SET: 'UTF-8', TRY: 'abc', NOSUGGEST: '!' });
    expect(model.tables.get('REP')).toEqual({ declared: 2, line: 5, rows: [{ fields: ['f', 'ph'], line: 6 }, { fields: ['^alot$', 'a_lot'], line: 7 }] });
    expect(model.affixes).toEqual([
      { kind: 'SFX', flag: 'A', cross: true, declared: 2, line: 9, rules: [
        { strip: 'y', add: 'ies', flags: ['B'], condition: '[^aeiou]y', line: 10 },
        { strip: '', add: 's', flags: [], condition: '.', line: 11 },
      ] },
      { kind: 'PFX', flag: 'B', cross: false, declared: 1, line: 12, rules: [{ strip: '', add: 'un', flags: [], condition: '.', line: 13 }] },
    ]);
    expect(model.declaredCount).toBe(3);
    expect(model.entries).toEqual([
      { word: 'party', flags: ['A'], notes: '', line: 1 },
      { word: 'km/h', flags: ['!', 'B'], notes: '', line: 2 },
      { word: 'old', flags: ['A', 'B'], notes: '\tpo:adj is:x', line: 3 },
      { word: 'new', flags: [], notes: ' po:adj', line: 4 },
    ]);
  });

  it.each([
    ['long', 'AaB1', ['Aa', 'B1']],
    ['num', '7,214,65000', ['7', '214', '65000']],
    ['UTF-8', 'áß𞤢', ['á', 'ß', '𞤢']],
  ])('understands FLAG %s', (style, written, flags) => {
    expect(read(`SET UTF-8\nFLAG ${style}\n`, `1\nword/${written}\n`).entries[0]?.flags).toEqual(flags);
  });

  it('looks up numbered flag sets', () => {
    const model = read('SET UTF-8\nAF 2\nAF AB\nAF C\nSFX A Y 1\nSFX A 0 s/2 .\n', '3\none/1\ntwo/2\nthree/3\n');
    expect(model.entries.map(({ flags }) => flags)).toEqual([['A', 'B'], ['C'], []]);
    expect(model.affixes[0]?.rules[0]?.flags).toEqual(['C']);
  });

  it('decodes old encodings', () => {
    const latin2 = parseHunspell(bytes('SET ISO8859-2\nTRY ', [0xb3], '\n'), bytes('1\n', [0xbf, 0xf3, 0xb3], 'w\n'));
    expect(latin2.entries[0]?.word).toBe('żółw');
    expect(latin2.settings.get('TRY')).toBe('ł');
    expect(parseHunspell(bytes('SET KOI8-R\n'), bytes('1\n', [0xc4, 0xc1], '\n')).entries[0]?.word).toBe('да');
    expect(parseHunspell(bytes('SET microsoft-cp1251\n'), bytes('1\n', [0xe4, 0xe0], '\n')).entries[0]?.word).toBe('да');
    expect(read('# note\r\nTRY a\r\nSET UTF-8\r\n', '1\r\nда\r\n').entries[0]?.word).toBe('да');
    // Hunspell's assumption when nothing is said.
    expect(parseHunspell(bytes('TRY a\n'), bytes('1\n', [0xe9], 't', [0xe9], '\n')).entries[0]?.word).toBe('été');
  });

  it('refuses encodings that Hunspell does not have', () => {
    for (const encoding of ['UTF-16', 'NOSUCH', 'Shift_JIS', 'x'.repeat(1000)]) {
      const run = () => read(`SET ${encoding}\n`, '0\n');
      expect(run).toThrow(DictionaryError);
      expect(run).toThrow(`The affix file names the encoding "${encoding.slice(0, 40)}", which Hunspell does not know.`);
    }
  });

  it('copes with byte-order marks, Windows line ends and missing pieces', () => {
    const model = read('\ufeffSET UTF-8\r\nSFX A Y 1\r\nSFX A 0 s .\r\n', '\ufeff2\r\nword/A\r\nend');
    expect([model.aff.hasByteOrderMark, model.dic.hasByteOrderMark]).toEqual([true, true]);
    expect(model.affixes[0]?.rules[0]?.condition).toBe('.');
    expect(model.entries.map(({ word }) => word)).toEqual(['word', 'end']);
    expect(read('', '').entries).toEqual([]);
    expect(read('', 'word\nother\n')).toMatchObject({ declaredCount: null, entries: [{ word: 'word', line: 0 }, { word: 'other', line: 1 }] });
    expect(read('SFX A\nPFX B 0 x .\nSFX C Y 1\nSFX C 0\n', '').unreadable).toEqual([0, 1, 3]);
  });

  it('keeps every byte of any file', async () => {
    const piece = fc.constantFrom('SET UTF-8', 'SET ISO8859-2', 'SFX A Y 1', 'SFX A 0 s .', 'word/A', '\n', '\r\n', '\r', '\ufeff', '3', '/', '\\/', ' ', '\t', 'é', '\0');
    const file = fc.oneof(fc.uint8Array({ maxLength: 60 }), fc.array(piece, { maxLength: 30 }).map((parts) => utf8(parts.join(''))));
    let read = 0;
    await fc.assert(
      fc.property(file, file, (aff, dic) => {
        let model;
        try {
          model = parseHunspell(aff, dic);
        } catch (error) {
          expect(error).toMatchObject({ code: 'unknown-encoding' });
          return;
        }
        read++;
        const edited = editHunspell(model, {});
        expect(edited.aff).toEqual(aff);
        expect(edited.dic).toEqual(dic);
      }),
      { numRuns: 1000 },
    );
    expect(read).toBeGreaterThan(700);
  });
});

describe('expandDictionary', () => {
  const aff = 'SET UTF-8\nFORBIDDENWORD !\nNEEDAFFIX ~\n' +
    'SFX A Y 2\nSFX A y ies [^aeiou]y\nSFX A 0 s [aeiou]y\nPFX B Y 1\nPFX B 0 re .\nSFX C N 1\nSFX C 0 er/D .\nSFX D N 1\nSFX D 0 s .\n';

  it('makes every form that Hunspell would accept', () => {
    expect(expandDictionary(aff, '5\nfly/A\nplay/AB\nwork/BC\nstem~/~\nroot/~C\n')).toEqual([
      'flies', 'fly', 'play', 'plays', 'replay', 'replays', 'rework', 'rooter', 'rooters', 'work', 'worker', 'workers',
    ]);
  });

  it('leaves out words that are forbidden', () => {
    expect(expandDictionary(aff, '3\nplay/A\nplays/!\nother/!\n')).toEqual(['play']);
  });

  it('stops at the limit', () => {
    const dic = `1000\n${Array.from({ length: 1000 }, (_, i) => `w${i}/B`).join('\n')}\n`;
    expect(expandDictionary(aff, dic, 2000)).toHaveLength(2000);
    expect(() => expandDictionary(aff, dic, 1999)).toThrow('This dictionary accepts more than 1999 words, too many to list.');
  });

  it('takes the strings as they are, whatever encoding the file names', () => {
    for (const aff of ['SET ISO8859-1\n', '\ufeffSET ISO8859-1\r\n', '# note\r\nSET KOI8-R\r\n']) expect(expandDictionary(aff, '1\nслово\n')).toEqual(['слово']);
  });
});
