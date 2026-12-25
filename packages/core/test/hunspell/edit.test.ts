import { createEngine } from '@spellseed/engine';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { editAndCheck, editHunspell, lintHunspell, parseHunspell, type EditCode } from '../../src/hunspell/index.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);

const AFF = "SET UTF-8\n# comment\nTRY abc\n\nSFX A Y 1\nSFX A 0 s .\nPFX B Y 1\nPFX B 0 un .\n";
const DIC = '4\nword/A\ndo/B\nblue\nred\tpo:adj\n';

/** Edits a dictionary and says what changed, after checking the outcome with Hunspell. */
async function edit(aff: string | Uint8Array, dic: string | Uint8Array, change: { add?: string[]; remove?: string[] }) {
  const model = parseHunspell(typeof aff === 'string' ? utf8(aff) : aff, typeof dic === 'string' ? utf8(dic) : dic);
  const edited = editHunspell(model, change);
  const engine = await createEngine(edited.aff, edited.dic);
  const accepts = (word: string) => engine.check(word);
  const changed = {
    aff: new TextDecoder().decode(edited.aff),
    dic: new TextDecoder().decode(edited.dic),
    bytes: edited,
    codes: Object.fromEntries(edited.notes.map(({ word, code }) => [word, code])) as Record<string, EditCode>,
    notes: edited.notes.map(({ text }) => text),
    accepted: Object.fromEntries([...(change.add ?? []), ...(change.remove ?? [])].map((word) => [word, accepts(word)])),
    accepts,
  };
  return changed;
}

describe('editHunspell', () => {
  it('adds words at the end and corrects the count', async () => {
    const { aff, dic, notes, accepted } = await edit(AFF, DIC, { add: ['green', 'km/h', ' blue '] });
    expect(dic).toBe('6\nword/A\ndo/B\nblue\nred\tpo:adj\ngreen\nkm\\/h\n');
    expect(aff).toBe(AFF);
    expect(notes).toEqual(['"green" was added.', '"km/h" was added.', '"blue" is already in the list.']);
    expect(accepted).toMatchObject({ green: true, 'km/h': true });
  });

  it('removes a word that stands alone by removing its line', async () => {
    const { aff, dic, notes, accepted } = await edit(AFF, DIC, { remove: ['red'] });
    expect(dic).toBe('3\nword/A\ndo/B\nblue\n');
    expect(aff).toBe(AFF);
    expect(notes).toEqual(['"red" was removed.']);
    expect(accepted).toEqual({ red: false });
  });

  it('refuses a form that a rule makes, and teaches the affix file how', async () => {
    const { aff, dic, notes, accepted, accepts } = await edit(AFF, DIC, { remove: ['words', 'undo'] });
    expect(aff).toBe(AFF.replace('SET UTF-8\n', 'SET UTF-8\nFORBIDDENWORD !\n'));
    expect(dic).toBe('6\nword/A\ndo/B\nblue\nred\tpo:adj\nwords/!\nundo/!\n');
    expect(notes[0]).toBe('"words" comes from "word" by a rule, so it is now refused by a line of its own (FORBIDDENWORD).');
    expect(accepted).toEqual({ words: false, undo: false });
    expect([accepts('word'), accepts('do'), accepts('Words')]).toEqual([true, true, false]);
  });

  it('keeps the forms of a word that is removed', async () => {
    const { dic, codes, accepted, accepts } = await edit(AFF, DIC, { remove: ['word'] });
    expect(dic).toBe('5\nword/!\nword/A\ndo/B\nblue\nred\tpo:adj\n');
    expect(codes).toEqual({ word: 'forms-kept' });
    expect(accepted).toEqual({ word: false });
    expect(accepts('words')).toBe(true);
  });

  it('uses the flag that is there already, and finds a free one in every style', async () => {
    const known = await edit(`${AFF}FORBIDDENWORD ?\n`, DIC, { remove: ['words'] });
    expect(known.aff).toBe(`${AFF}FORBIDDENWORD ?\n`);
    expect(known.dic).toContain('words/?\n');
    const taken = await edit(`${AFF}NOSUGGEST !\nKEEPCASE *\nCOMPOUNDRULE 1\nCOMPOUNDRULE +~\n`, DIC, { remove: ['words'] });
    expect(taken.dic).toContain('words/=\n');
    const long = await edit(AFF.replace('TRY', 'FLAG long\nTRY').replace(/([SP]FX) (.)/g, '$1 $2$2'), DIC.replace(/\/(.)/g, '/$1$1'), { remove: ['words'] });
    expect(long.aff).toContain('FLAG long\nFORBIDDENWORD !!\n');
    expect(long.accepted).toEqual({ words: false });
    const numbers = await edit(AFF.replace('TRY', 'FLAG num\nTRY').replaceAll('FX A', 'FX 65000').replaceAll('FX B', 'FX 2'), DIC.replace('/A', '/65000').replace('/B', '/2'), { remove: ['words'] });
    expect(numbers.aff).toContain('FORBIDDENWORD 64999\n');
    expect(numbers.accepted).toEqual({ words: false });
  });

  it('adds to the table of numbered flag sets when there is one', async () => {
    const aff = AFF.replace('TRY', 'AF 2\nAF A\nAF B\nTRY');
    const dic = DIC.replace('/A', '/1').replace('/B', '/2');
    const { aff: after, dic: words, accepted, accepts } = await edit(aff, dic, { remove: ['words'] });
    expect(after).toBe(aff.replace('SET UTF-8\n', 'SET UTF-8\nFORBIDDENWORD !\n').replace('AF 2\nAF A\nAF B\n', 'AF 3\nAF A\nAF B\nAF !\n'));
    expect(words).toContain('words/3\n');
    expect(accepted).toEqual({ words: false });
    expect([accepts('word'), accepts('undo')]).toEqual([true, true]);
  });

  it('allows a refused word again', async () => {
    const aff = `${AFF}FORBIDDENWORD !\n`;
    const back = await edit(aff, '3\nword/A\nwords/!\nold/!\n', { add: ['words', 'old'], remove: [] });
    expect(back.dic).toBe('3\nword/A\nwords\nold\n');
    expect(back.accepted).toEqual({ words: true, old: true });
    const again = await edit(aff, '2\nword/!\nword/A\n', { add: ['word'] });
    expect(again.dic).toBe('1\nword/A\n');
    expect(again.codes).toEqual({ word: 'allowed-again' });
  });

  it('explains what it cannot do', async () => {
    const { bytes, codes, notes } = await edit(AFF, DIC, { add: ['a\\b', '', 'x\ty'], remove: ['Blue', 'nothing', 'Words'] });
    expect(codes).toEqual({ 'a\\b': 'not-writable', '': 'not-writable', 'x\ty': 'not-writable', Blue: 'is-a-capital', nothing: 'not-found', Words: 'is-a-capital' });
    expect(notes[0]).toBe('"Blue" is accepted because "blue" is. Remove that instead.');
    expect(bytes.aff).toEqual(utf8(AFF));
    expect(bytes.dic).toEqual(utf8(DIC));
  });

  it('refuses compounds, which no single line makes', async () => {
    const compounds = await edit(`${AFF}COMPOUNDFLAG C\nCOMPOUNDMIN 1\n`, '2\nfoo/C\nbar/C\n', { remove: ['foobar'] });
    expect(compounds.codes).toEqual({ foobar: 'forbidden' });
    expect([compounds.accepts('foobar'), compounds.accepts('barfoo')]).toEqual([false, true]);
    const hyphens = await edit(AFF, DIC, { remove: ['blue-red'] });
    expect([hyphens.accepts('blue-red'), hyphens.accepts('red-blue')]).toEqual([false, true]);
    const without = await edit(`${AFF}BREAK 0\n`, DIC, { remove: ['blue-red'] });
    expect(without.codes).toEqual({ 'blue-red': 'not-found' });
  });

  it('finds every way in which affixes come together', async () => {
    const rules = [
      // The first of two suffixes brings the prefix, or the second, or the word has it.
      ['PFX P Y 1', 'PFX P 0 wa .', 'SFX A Y 1', 'SFX A 0 ha/BP .', 'SFX B Y 1', 'SFX B 0 ma .'],
      ['PFX P Y 1', 'PFX P 0 wa .', 'SFX A Y 1', 'SFX A 0 ha/B .', 'SFX B Y 1', 'SFX B 0 ma/P .'],
      ['PFX P Y 1', 'PFX P 0 wa .', 'SFX A Y 1', 'SFX A 0 hama/P .'],
      // The prefix brings the suffix.
      ['PFX A Y 1', 'PFX A 0 wa/B .', 'SFX B Y 1', 'SFX B 0 hama .'],
    ];
    for (const lines of rules) {
      const { codes, accepted } = await edit(`SET UTF-8\n${lines.join('\n')}\n`, '1\nkitab/A\n', { remove: ['wakitabhama'] });
      expect(codes, lines.join()).toEqual({ wakitabhama: 'forbidden' });
      expect(accepted).toEqual({ wakitabhama: false });
    }
  });

  it('knows a word with marks that the dictionary ignores', async () => {
    const { codes, dic, accepted } = await edit('SET UTF-8\nIGNORE \u064b\n', '2\nكتاب\nباب\n', { remove: ['كتاب\u064b'], add: ['باب\u064b'] });
    expect(codes).toEqual({ 'كتاب\u064b': 'removed', 'باب\u064b': 'already-there' });
    expect(dic).toBe('1\nباب\n');
    expect(accepted).toEqual({ 'كتاب\u064b': false, 'باب\u064b': true });
  });

  it('refuses a word with a hyphen at its edge', async () => {
    const { codes, accepted, accepts } = await edit('SET UTF-8\n', '2\nfoo-\nfoo\n', { remove: ['foo-', '-foo'] });
    expect(codes).toEqual({ 'foo-': 'forbidden', '-foo': 'forbidden' });
    expect(accepted).toEqual({ 'foo-': false, '-foo': false });
    expect(accepts('foo')).toBe(true);
    const other = await edit("SET UTF-8\nBREAK 1\nBREAK '\n", '2\nd\nenfants\n', { remove: ["d'enfants", 'd-enfants'] });
    expect(other.codes).toEqual({ "d'enfants": 'forbidden', 'd-enfants': 'not-found' });
    expect(other.accepted).toEqual({ "d'enfants": false, 'd-enfants': false });
  });

  it('asks Hunspell about what was removed, and refuses what is still accepted', async () => {
    const model = parseHunspell(utf8(AFF), utf8(DIC));
    const asked: string[][] = [];
    let refusals = 1;
    const judged = await editAndCheck(model, { remove: ['nothing', 'red'] }, async (_, words) => {
      asked.push(words);
      return refusals-- > 0 ? ['nothing'] : [];
    });
    expect(asked).toEqual([['nothing', 'red'], ['nothing', 'red']]);
    expect(judged.notes.map(({ code }) => code)).toEqual(['forbidden', 'removed']);
    expect(new TextDecoder().decode(judged.dic)).toBe('4\nword/A\ndo/B\nblue\nnothing/!\n');
    const never = await editAndCheck(model, { remove: ['red'] }, async (_, words) => words);
    expect(never.notes).toEqual([{ word: 'red', code: 'still-accepted', text: '"red" is still accepted by Hunspell, and no line in the list can change that.' }]);
  });

  it('knows which letters ISO8859-1 and its relatives do not have', async () => {
    for (const encoding of ['ISO8859-1', 'ISO8859-9', 'TIS620-2533']) {
      const { codes, dic } = await edit(`SET ${encoding}\n`, '1\na\n', { add: ['œuvre', '€', 'l’a', 'Ÿ'] });
      expect(codes, encoding).toEqual({ œuvre: 'not-in-encoding', '€': 'not-in-encoding', 'l’a': 'not-in-encoding', Ÿ: 'not-in-encoding' });
      expect(dic).toBe('1\na\n');
    }
    expect((await edit('SET ISO8859-1\n', '1\na\n', { add: ['é'] })).codes).toEqual({ é: 'added' });
    expect((await edit('SET ISO8859-9\n', '1\na\n', { add: ['ş'] })).codes).toEqual({ ş: 'added' });
    expect((await edit('SET ISO8859-15\n', '1\na\n', { add: ['œuvre'] })).accepted).toEqual({ œuvre: true });
  });

  it('writes in the encoding of the dictionary', async () => {
    const latin2 = Uint8Array.from('SET ISO8859-2\r\nTRY a\r\n', (char) => char.charCodeAt(0));
    const words = Uint8Array.from([0x31, 13, 10, 0xb3, 0xf3, 0x64, 0xbc]);
    const { bytes, codes, accepted } = await edit(latin2, words, { add: ['żółw', 'слово'] });
    expect([...bytes.dic]).toEqual([0x32, 13, 10, 0xb3, 0xf3, 0x64, 0xbc, 13, 10, 0xbf, 0xf3, 0xb3, 0x77, 13, 10]);
    expect(codes).toEqual({ żółw: 'added', слово: 'not-in-encoding' });
    expect(accepted).toEqual({ żółw: true, слово: false });
  });

  it('finds words whose accents are stored apart, and keeps byte-order marks', async () => {
    const { dic, accepted } = await edit(AFF, '\ufeff2\ncafe\u0301\nthe\u0301\n', { remove: ['café'] });
    expect(dic).toBe('1\nthe\u0301\n');
    expect(accepted).toEqual({ café: false });
    const { bytes } = await edit(AFF, '\ufeff1\na\n', { add: ['b'] });
    expect(bytes.dic).toEqual(utf8('\ufeff2\na\nb\n'));
  });

  it('puts the missing count in', async () => {
    const { dic, accepted, accepts } = await edit(AFF, 'blue\nred\n', { add: ['green'] });
    expect(dic).toBe('3\nblue\nred\ngreen\n');
    expect([accepted['green'], accepts('blue'), accepts('red')]).toEqual([true, true, true]);
    expect((await edit(AFF, '', { add: ['green'] })).dic).toBe('1\ngreen\n');
    expect((await edit(AFF, 'blue\nred\n', { remove: ['blue'] })).dic).toBe('1\nred\n');
  });

  it('says so when no flag is left to refuse words with', async () => {
    const flags = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((flag) => flag !== '/');
    const rules = flags.map((flag) => `SFX ${flag} Y 1\nSFX ${flag} 0 ${flag === '#' ? 'x' : 's'} .\n`).join('');
    await expect(edit(`SET UTF-8\n${rules}`, '1\nword/A\n', { remove: ['words'] })).rejects.toMatchObject({ code: 'no-free-flag' });
  });

  it('gives way to "add" when a word is to be added and removed at once', async () => {
    expect((await edit(AFF, DIC, { add: ['blue'], remove: ['blue'] })).dic).toBe(DIC);
  });

  it('leaves every other line and word as it was', async () => {
    const lines = ['word/A', 'do/B', 'do/AB', 'blue', 'red\tpo:adj', 'ñandú/A', 'x-y', 'a\\/b/A', 'words', 'Paris/A', 'undone'];
    const asked = ['word', 'words', 'undo', 'do', 'dos', 'undos', 'blue', 'red', 'ñandú', 'ñandús', 'x-y', 'a/b', 'a/bs', 'Paris', 'Pariss', 'undone', 'green', 'zebra'];
    await fc.assert(
      fc.asyncProperty(fc.uniqueArray(fc.constantFrom(...lines)), fc.uniqueArray(fc.constantFrom(...asked)), fc.uniqueArray(fc.constantFrom(...asked)), fc.constantFrom('\n', '\r\n'), async (own, add, remove, end) => {
        const [aff, dic] = [AFF.replaceAll('\n', end), [own.length, ...own, ''].join(end)];
        const before = await createEngine(aff, dic);
        const { dic: after, accepts, bytes } = await edit(aff, dic, { add, remove });
        for (const word of asked) {
          const expected = add.includes(word) ? true : remove.includes(word) ? false : before.check(word);
          expect(accepts(word), word).toBe(expected);
        }
        before.dispose();
        // Lines go only when their word was to be removed; those that stay keep their order.
        const kept = own.filter((line) => after.split(end).includes(line));
        for (const line of own) if (!kept.includes(line)) expect(remove).toContain(line.split(/[/\t]/)[0]);
        expect(after.split(end).filter((line) => own.includes(line))).toEqual(kept);
        expect(lintHunspell(parseHunspell(bytes.aff, bytes.dic)).filter(({ severity, code }) => severity !== 'note' && code !== 'duplicate-entry')).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});
