import { createChecker } from '@spellseed/checker';
import { createEngine } from '@spellseed/engine';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileDictionary, DictionaryError, expandDictionary } from '../../src/hunspell/index.ts';
import { suspicion, wordStates } from '../../src/review/index.ts';
import { buildLexicon, newSource } from '../../src/text/index.ts';
import type { CompiledDictionary, Decision, LanguageSettings } from '../../src/types.ts';
import { both, compile, members, NO_TEXT, prefix, project, suffix, type ProjectParts } from './helpers.ts';

/** Lines of a table or an affix class without their first word, or the values of a directive. */
function rows({ aff }: CompiledDictionary, name: string): string[] {
  return aff.split('\n').filter((line) => line.startsWith(`${name} `)).map((line) => line.slice(name.length + 1));
}

const wordLines = ({ dic }: CompiledDictionary) => dic.trimEnd().split('\n').slice(1);

/** Asks Hunspell and the checker; both must say what is expected. */
async function verdicts(compiled: CompiledDictionary, words: string[]): Promise<Record<string, boolean>> {
  const engine = await createEngine(compiled.aff, compiled.dic);
  const checker = createChecker(compiled.aff, compiled.dic);
  const result: Record<string, boolean> = {};
  for (const word of words) {
    result[word] = engine.check(word);
    expect(checker.check(word), word).toBe(result[word]);
  }
  engine.dispose();
  return result;
}

const all = (value: boolean, ...words: string[]) => Object.fromEntries(words.map((word) => [word, value]));

describe('the affix file', () => {
  it('declares encoding, flags, special flags and suggestion limits', () => {
    const compiled = compile({ words: ['a'] });
    expect(compiled.aff.split('\n')[0]).toBe('SET UTF-8');
    expect(rows(compiled, 'FLAG')).toEqual(['num']);
    expect(rows(compiled, 'NOSUGGEST')).toEqual(['60001']);
    expect(rows(compiled, 'FORBIDDENWORD')).toEqual(['60002']);
    expect(rows(compiled, 'MAXNGRAMSUGS')).toHaveLength(1);
    expect(rows(compiled, 'MAXDIFF')).toHaveLength(1);
    expect(rows(compiled, 'LANG')).toEqual([]);
    expect(rows(compiled, 'IGNORE')).toEqual([]);
  });

  it('names the dictionary and its licence in comments that cannot break out of their line', () => {
    const made = project({ words: ['a'] });
    made.info = { ...made.info, title: 'Lad\nSFX 1 Y 1\r\nx', licence: 'CC-BY-4.0' };
    const comments = compileDictionary(made, NO_TEXT, []).aff.split('\n').filter((line) => line.startsWith('#'));
    expect(comments).toEqual(['# Lad SFX 1 Y 1 x 1.0.0', '# Licence: CC-BY-4.0', '# Made with Spellseed']);
  });

  it('lists letters by frequency, counting endings as often as they are used', () => {
    expect(rows(compile({ words: ['baab', 'ca', 'a'] }), 'TRY')).toEqual(['abc']);
    const compiled = compile({ patterns: [{ ops: [suffix('z')], members: members('ab', 'ac', 'ad') }] });
    expect(rows(compiled, 'TRY')).toEqual(['azbcd']);
  });

  it('groups letters that differ only in accents, hooks and strokes', () => {
    expect(rows(compile({ words: ['eéẹ', 'ẹ́', 'ɓa', 'ŋo'] }), 'MAP')).toEqual(['3', 'bɓ', 'eéẹ(ẹ́)', 'nŋ']);
    // The plain letter is what people type, even in a language that does not have it.
    expect(rows(compile({ words: ['ʉk'] }), 'MAP')).toEqual(['1', 'uʉ']);
  });

  it('switches on Turkic capitals under a name that Hunspell knows', () => {
    const lang = (tag: string) => rows(compile({ language: { tag, casing: 'turkic' }, words: ['a'] }), 'LANG');
    expect(['tr', 'az-Latn', 'crh', 'gag', 'kk-Latn', 'tt-Latn'].map(lang)).toEqual([['tr_TR'], ['az_AZ'], ['crh'], ['tr_TR'], ['tr_TR'], ['tr_TR']]);
  });

  it('always says where words may be broken', () => {
    expect(rows(compile({ words: ['a'] }), 'BREAK')).toEqual(['5', '-', '^-', '-$', '·', '‧']);
    const inside = { splitAtHyphen: false, wordChars: "'-·‧" };
    expect(rows(compile({ language: inside, words: ['a'] }), 'BREAK')).toEqual(['0']);
  });

  it('turns corrections into replacements of exactly that word', async () => {
    const no = (word: string, fix: string): Decision => ({ word, verdict: 'no', fix });
    const compiled = compile({ words: ['the', 'a', 'lot', 'other'], decisions: [no('teh', 'the'), no('alot', 'a lot'), no('thier', 'their')] });
    // "their" is not accepted, so Hunspell could not offer it.
    expect(rows(compiled, 'REP')).toEqual(['2', '^alot$ a_lot', '^teh$ the']);
    const engine = await createEngine(compiled.aff, compiled.dic);
    expect(engine.suggest('teh')[0]).toBe('the');
    expect(engine.suggest('alot')[0]).toBe('a lot');
    expect(createChecker(compiled.aff, compiled.dic).suggest('alot')[0]).toBe('a lot');
    engine.dispose();
  });
});

describe('patterns', () => {
  it('become one suffix class and one prefix class that do not combine', async () => {
    const compiled = compile({ patterns: [{ ops: [suffix('ler'), prefix('na'), suffix('', 'v')], members: members('ev', 'dev') }] });
    expect(rows(compiled, 'PFX')).toEqual(['1 N 1', '1 0 na .']);
    expect(rows(compiled, 'SFX')).toEqual(['2 N 2', '2 0 ler .', '2 v 0 v']);
    expect(wordLines(compiled)).toEqual(['dev/1,2', 'ev/1,2']);
    expect(compiled.stats).toEqual({ entries: 2, accepts: 8, patterns: 1 });
    expect(await verdicts(compiled, ['ev', 'evler', 'naev', 'e', 'Evler', 'NAEV', 'naevler', 'nae', 'evle'])).toEqual({
      ...all(true, 'ev', 'evler', 'naev', 'e', 'Evler', 'NAEV'),
      ...all(false, 'naevler', 'nae', 'evle'),
    });
  });

  it('combine when every prefix goes with every suffix', async () => {
    const ops = [prefix('na'), prefix('vi'), suffix('s'), both('na', 's'), both('vi', 's')];
    const compiled = compile({ patterns: [{ ops, members: members('kitab') }] });
    expect(rows(compiled, 'PFX')).toEqual(['1 Y 2', '1 0 na .', '1 0 vi .']);
    expect(rows(compiled, 'SFX')).toEqual(['2 Y 1', '2 0 s .']);
    expect(wordLines(compiled)).toEqual(['kitab/1,2']);
    expect(await verdicts(compiled, ['nakitabs', 'vikitabs', 'kitabs', 'vikitab', 'navikitab'])).toEqual({
      ...all(true, 'nakitabs', 'vikitabs', 'kitabs', 'vikitab'),
      ...all(false, 'navikitab'),
    });
  });

  it('list the forms with both ends when a prefix or an ending never stands alone', async () => {
    const ops = [prefix('na'), suffix('s'), both('na', 's'), both('vi', 't')];
    const compiled = compile({ patterns: [{ ops, members: members('kitab') }] });
    expect(rows(compiled, 'PFX')[0]).toMatch(/^\d+ N 1$/);
    expect(wordLines(compiled)).toEqual(expect.arrayContaining(['nakitabs', 'vikitabt']));
    expect(await verdicts(compiled, ['nakitab', 'kitabs', 'nakitabs', 'vikitabt', 'vikitab', 'kitabt', 'nakitabt', 'vikitabs'])).toEqual({
      ...all(true, 'nakitab', 'kitabs', 'nakitabs', 'vikitabt'), ...all(false, 'vikitab', 'kitabt', 'nakitabt', 'vikitabs'),
    });
  });

  it('do not eat a whole word, and still use the rules for its other forms', async () => {
    const compiled = compile({ patterns: [{ ops: [suffix('a', 'o'), suffix('n')], members: members('ko', 'o') }] });
    expect(wordLines(compiled)).toEqual(['ko/1', 'o/1']);
    expect(await verdicts(compiled, ['ka', 'kon', 'on', 'a'])).toEqual({ ...all(true, 'ka', 'kon', 'on'), a: false });
  });

  it('list the forms with both ends when one combination is missing', async () => {
    const compiled = compile({ patterns: [{ ops: [prefix('na'), prefix('vi'), suffix('s'), both('na', 's')], members: members('kitab') }] });
    expect(rows(compiled, 'PFX')[0]).toBe('1 N 2');
    expect(wordLines(compiled)).toEqual(['kitab/1,2', 'nakitabs']);
    expect(await verdicts(compiled, ['nakitabs', 'vikitabs'])).toEqual({ nakitabs: true, vikitabs: false });
  });

  it('list the forms of a word with exceptions', async () => {
    const compiled = compile({
      patterns: [{ ops: [suffix('ler'), suffix('i'), suffix('de')], members: [...members('ev'), { word: 'diş', verdict: 'yes', except: [2] }] }],
    });
    expect(wordLines(compiled)).toEqual(['diş', 'dişi', 'dişler', 'ev/1']);
    expect(await verdicts(compiled, ['dişi', 'dişde', 'evde'])).toEqual({ dişi: true, dişde: false, evde: true });
  });

  it('do not lend their prefixes to the suffixes of another pattern', async () => {
    const first = { ops: [prefix('a'), suffix('b'), both('a', 'b')], members: members('sun') };
    const second = { ops: [prefix('c'), suffix('d'), both('c', 'd')], members: members('sun', 'mun') };
    const compiled = compile({ patterns: [first, second] });
    expect(await verdicts(compiled, ['asunb', 'csund', 'cmund', 'asund', 'csunb', 'amunb'])).toEqual({
      ...all(true, 'asunb', 'csund', 'cmund'),
      ...all(false, 'asund', 'csunb', 'amunb'),
    });
    expect(wordLines(compiled)).toEqual(['csun', 'csund', 'mun/3,4', 'sun/1,2', 'sund']);
  });

  it('take letters off only where they are, whatever these letters mean in a condition', async () => {
    const compiled = compile({
      language: { wordChars: "'-.[^]" },
      patterns: [{ ops: [suffix('x', '.b'), suffix('y', '[a]'), prefix('z', '^')], members: members('a.b', 'o[a]', '^e', 'acb') }],
    });
    expect(await verdicts(compiled, ['ax', 'oy', 'ze', 'acb', 'acx', 'cx'])).toEqual({ ...all(true, 'ax', 'oy', 'ze', 'acb'), ...all(false, 'acx', 'cx') });
  });

  it('use no rule for acronyms, whose rules Hunspell would also apply in small letters', async () => {
    const compiled = compile({ patterns: [{ ops: [suffix('e', 'a')], members: members('EA', 'ea') }] });
    expect(wordLines(compiled)).toEqual(['EA', 'ea/1']);
    const alone = compile({ patterns: [{ ops: [suffix('e', 'a'), suffix("'s")], members: members('EA') }] });
    expect(await verdicts(alone, ['EA', "EA's", "EA'S", 'EE'])).toEqual({ ...all(true, 'EA', "EA's", "EA'S"), EE: false });
  });

  it('leave out what is switched off or was refused, and keep irregular forms', async () => {
    const compiled = compile({
      patterns: [
        { ops: [suffix('s')], members: [...members('goat'), { word: 'sheep', verdict: 'no', except: [] }], example: { base: 'goat', forms: ['goats', 'geese'] } },
        { ops: [suffix('en')], members: members('ox'), example: { base: 'ox', forms: ['oxen', 'kine'] }, enabled: false },
      ],
    });
    expect(expandDictionary(compiled.aff, compiled.dic)).toEqual(['geese', 'goat', 'goats']);
    expect(compiled.stats.patterns).toBe(1);
  });

  it('stay with whole letters, so that accents are not torn off', () => {
    const compiled = compile({ words: [], patterns: [{ ops: [suffix('ọ', 'o')], members: members('ko', 'kọ́') }] });
    expect(expandDictionary(compiled.aff, compiled.dic)).toEqual(['ko', 'kọ', 'kọ́']);
  });
});

describe('words', () => {
  it('are counted, sorted by code point and written once', () => {
    const compiled = compile({ words: ['ɓa', 'Zo', 'a', '𞤢𞤣'], patterns: [{ ops: [suffix('b')], members: members('a') }, { ops: [suffix('b')], members: members('a') }] });
    expect(compiled.dic).toBe('7\nZo\na/1,2\nɓa\n𞤀𞤁/60001,60003\n𞤀𞤣/60003\n𞤢𞤣\n'.replace('7', '6'));
    expect(compiled.stats).toEqual({ entries: 6, accepts: 5, patterns: 2 });
  });

  it('may hold slashes and digits, but no spaces, backslashes or control characters', async () => {
    const compiled = compile({ language: { wordChars: "'-/2" }, words: ['a/b', '/c', '2nd', 'foo bar', 'x\\y', 'tab\tbed', 'line\nend', '1984'] });
    expect(wordLines(compiled)).toEqual(['\\/c', '2nd', 'a\\/b']);
    expect(await verdicts(compiled, ['a/b', '/c', '2nd', 'a', '1984'])).toEqual({ ...all(true, 'a/b', '/c', '2nd', '1984'), a: false });
    expect(compiled.warnings).toEqual(['Left out because of a space, a backslash or a control character in it (4): "foo bar", "line\nend", "tab\tbed", "x\\y"']);
  });

  it('are refused above the length that Hunspell reads, counted in bytes', async () => {
    const [fits, tooLong] = ['ጸ'.repeat(99) + 'ab', 'ጸ'.repeat(100)];
    const compiled = compile({ language: { casing: 'none' }, words: [fits, tooLong] });
    expect(wordLines(compiled)).toEqual([fits]);
    expect(compiled.warnings[0]).toMatch(/^Left out because Hunspell does not check words this long \(1\)/);
    expect(await verdicts(compiled, [fits, tooLong])).toEqual({ [fits]: true, [tooLong]: false });
  });

  it('that must not be suggested carry the flag, and so do their forms', async () => {
    const compiled = compile({
      words: ['dame', 'dames'],
      decisions: [{ word: 'damn', verdict: 'yes', noSuggest: true }, { word: 'dams', verdict: 'yes', noSuggest: true }],
      patterns: [{ ops: [suffix('s')], members: members('damn', 'dam') }],
    });
    expect(wordLines(compiled)).toEqual(['dam', 'dame', 'dames', 'damn/1,60001', 'dams/60001']);
    const engine = await createEngine(compiled.aff, compiled.dic);
    const checker = createChecker(compiled.aff, compiled.dic);
    for (const judge of [engine, checker]) {
      expect(judge.check('damns')).toBe(true);
      for (const typed of ['damnz', 'damnss', 'damz', 'damm']) {
        for (const word of ['damn', 'damns', 'dams']) expect(judge.suggest(typed), typed).not.toContain(word);
      }
    }
    engine.dispose();
  });

  it('refused with a hyphen stay refused although both halves are known', async () => {
    const compiled = compile({ words: ['foo', 'bar'], decisions: [{ word: 'foo-bar', verdict: 'no' }, { word: 'foo-baz', verdict: 'no' }] });
    expect(wordLines(compiled)).toEqual(['bar', 'foo', 'foo-bar/60002']);
    expect(await verdicts(compiled, ['foo-bar', 'Foo-bar', 'bar-foo', 'foo'])).toEqual({ ...all(false, 'foo-bar', 'Foo-bar'), ...all(true, 'bar-foo', 'foo') });
  });

  it('refused with a hyphen stay refused when the text shows them in other capitals by now', async () => {
    const made = project({ words: ['ev', 'göl'], decisions: [{ word: 'EV-GÖL', verdict: 'no' }] });
    made.sources = [newSource({ title: 'Later', text: 'burada ev-göl var, ev-göl.' }, made.language)];
    const lexicon = buildLexicon(made);
    const compiled = compileDictionary(made, lexicon, wordStates(made, lexicon, suspicion(lexicon, made.language)));
    expect(await verdicts(compiled, ['ev-göl', 'göl-ev'])).toEqual({ 'ev-göl': false, 'göl-ev': true });
  });

  it('refused with a hyphen stay refused in capitals although only names and the other capitals have the halves', async () => {
    const names = compile({ words: ['Ev', 'göl'], decisions: [{ word: 'ev-göl', verdict: 'no' }] });
    expect(await verdicts(names, ['ev-göl', 'Ev-göl', 'EV-GÖL', 'göl-Ev'])).toEqual({ ...all(false, 'ev-göl', 'Ev-göl', 'EV-GÖL'), 'göl-Ev': true });
    const small = compile({ words: ['ev', 'göl'], decisions: [{ word: 'Ev-göl', verdict: 'no' }] });
    expect(await verdicts(small, ['ev-göl', 'Ev-göl', 'EV-GÖL', 'göl-ev'])).toEqual({ ...all(false, 'ev-göl', 'Ev-göl', 'EV-GÖL'), 'göl-ev': true });
  });

  it.each<[string, string, string[], Partial<LanguageSettings>?]>([
    ['after an ʻokina', 'ʻohana-nui', ['ʻOhana-nui'], { tag: 'haw', apostrophe: 'ʻ', wordChars: 'ʻ-', edgeChars: 'ʻ' }],
    ['after a click', 'ǂgao-ǂgao', ['ǂGao-ǂgao']],
    ['after an apostrophe', "'tis-so", ["'Tis-so"]],
    ['before others inside', 'foo-isiZulu', ['Foo-isiZulu', 'FOO-ISIZULU', 'foo-isizulu']],
    ['newer than Hunspell', 'ʉla-foo', ['Ʉla-foo', 'ɄLA-FOO']],
    ['of Greek headlines', 'φόο-μπάρ', ['Φόο-μπάρ', 'ΦΌΟ-ΜΠΆΡ', 'ΦΟΟ-ΜΠΑΡ'], { tag: 'el' }],
    ['of a ligature', 'ան-և', ['Ան-և', 'ԱՆ-ԵՎ'], { tag: 'hy' }],
    ['that take two letters for one', 'foo-straße', ['Foo-straße', 'FOO-STRASSE', 'FOO-STRAßE'], { tag: 'de' }],
  ])('refused with a hyphen stay refused in capitals %s', async (_, word, capitals, settings = {}) => {
    const [start, end] = word.split('-') as [string, string];
    const compiled = compile({ language: settings, words: [start, end, 'xa'], decisions: [{ word, verdict: 'no' }] });
    const others = [start, end, `xa-${end}`, `${start}-xa`];
    expect(await verdicts(compiled, [word, ...capitals, ...others])).toEqual({ ...all(false, word, ...capitals), ...all(true, ...others) });
  });

  it('refused with a hyphen stay refused where only our own line for capitals has one half', async () => {
    for (const [word, half] of [['foo-IsiZulu', 'isiZulu'], ['foo-Ʉla', 'ʉla'], ['Ʉla-foo', 'ʉla']] as const) {
      const compiled = compile({ words: ['foo', half], decisions: [{ word, verdict: 'no' }] });
      expect(await verdicts(compiled, [word, word.toUpperCase(), 'foo', half])).toEqual({ ...all(false, word, word.toUpperCase()), ...all(true, 'foo', half) });
    }
  });

  it('refused with a hyphen and capitals leave the word in small letters alone', async () => {
    const compiled = compile({ words: ['x', 'ray', 'ʉla'], decisions: [
      { word: 'X-Ray', verdict: 'no' }, { word: 'x-ray', verdict: 'yes' }, { word: 'Ʉla-Ray', verdict: 'no' }, { word: 'ʉla-ray', verdict: 'yes' },
    ] });
    expect(await verdicts(compiled, ['x-ray', 'X-ray', 'X-RAY', 'ʉla-ray', 'Ʉla-ray', 'ɄLA-RAY'])).toEqual(all(true, 'x-ray', 'X-ray', 'X-RAY', 'ʉla-ray', 'Ʉla-ray', 'ɄLA-RAY'));
  });

  it('refused with a hyphen do not take the name of the same letters along', async () => {
    const decisions: Decision[] = [{ word: 'ev-göl', verdict: 'no' }, { word: 'Ev-Göl', verdict: 'yes' }];
    const compiled = compile({ words: ['Ev', 'göl'], decisions });
    expect(await verdicts(compiled, ['Ev-Göl', 'EV-GÖL', 'ev-göl', 'Ev-göl'])).toEqual({ ...all(true, 'Ev-Göl', 'EV-GÖL'), ...all(false, 'ev-göl', 'Ev-göl') });
  });

  it('refused stay refused when a pattern makes them, in any capitals, and take nothing else along', async () => {
    const refused: Decision[] = [{ word: 'Childs', verdict: 'no' }, { word: 'dog', verdict: 'no' }, { word: 'Went', verdict: 'no' }];
    const pattern = { ops: [suffix('s'), suffix('ish')], members: members('child', 'dog', 'cat') };
    const compiled = compile({ decisions: refused, patterns: [{ ...pattern, example: { base: 'go', forms: ['went', 'ybuh'] } }] });
    expect(await verdicts(compiled, ['childs', 'Childs', 'CHILDS', 'dog', 'Dog', 'went'])).toEqual(all(false, 'childs', 'Childs', 'CHILDS', 'dog', 'Dog', 'went'));
    expect(await verdicts(compiled, ['child', 'childish', 'dogs', 'dogish', 'cat', 'cats', 'ybuh'])).toEqual(all(true, 'child', 'childish', 'dogs', 'dogish', 'cat', 'cats', 'ybuh'));
    expect(wordLines(compiled)).toEqual(['cat/1', 'child', 'childish', 'dogish', 'dogs', 'ybuh']);
    expect(compiled.warnings).toEqual([]);
  });

  it('refused in small letters leave the forms of a name alone', async () => {
    const compiled = compile({ decisions: [{ word: 'balian', verdict: 'no' }, { word: 'Balian', verdict: 'yes' }], patterns: [{ ops: [suffix('an')], members: members('Bali', 'bali') }] });
    expect(await verdicts(compiled, ['bali', 'Balian', 'balian'])).toEqual({ ...all(true, 'bali', 'Balian'), balian: false });
  });

  it('make an empty dictionary when there are none', async () => {
    const compiled = compile({});
    expect(compiled.dic).toBe('0\n');
    expect(compiled.stats).toEqual({ entries: 0, accepts: 0, patterns: 0 });
    expect(await verdicts(compiled, ['a', '7'])).toEqual({ a: false, 7: true });
  });
});

describe('real ways of writing', () => {
  const cases: [name: string, parts: ProjectParts, accepted: string[], refused: string[]][] = [
    ['Yoruba, whatever way the accents were typed', { language: { tag: 'yo' }, words: ['ẹ́kọ̀ọ́'] },
      ['ẹ́kọ̀ọ́', 'e\u0323\u0301ko\u0323\u0300o\u0323\u0301', 'e\u0301\u0323ko\u0300\u0323o\u0301\u0323', 'é\u0323kò\u0323ó\u0323', 'Ẹ́kọ̀ọ́', 'E\u0301\u0323KO\u0300\u0323O\u0301\u0323'],
      ['ekoo', 'ẹkọọ', 'ẹ̀kọ̀ọ́']],
    ['Turkish', { language: { tag: 'tr', casing: 'turkic' }, words: ['İstanbul', 'ılık', 'iğne'], patterns: [{ ops: [suffix("'da")], members: members('Iğdır') }] },
      ['İSTANBUL', 'İstanbul', 'Ilık', 'ILIK', 'İğne', 'İĞNE', "Iğdır'da", "IĞDIR'DA", 'Iğdır’da'], ['ISTANBUL', 'Istanbul', 'istanbul', 'İlık', 'Iğne', 'ilik']],
    ['Armenian with intonation marks and the ligature', { language: { tag: 'hy', ignoreChars: '՛՜՞' }, words: ['և', 'բարև', 'ինչու'] },
      ['ինչո՞ւ', 'Ինչու՞', 'բարև՛', 'Բարև', 'ԲԱՐԵՎ', 'Եվ', 'ԵՎ'], ['ԲԱՐԵՒ', 'բարեվ']],
    ['Western Armenian', { language: { tag: 'hyw' }, words: ['և'] }, ['Եւ', 'ԵՒ'], ['Եվ']],
    ['Greek, with and without accents on capitals', { language: { tag: 'el' }, words: ['λόγος', 'προϊόν', 'Μαΐου'] },
      ['Λόγος', 'ΛΌΓΟΣ', 'ΛΟΓΟΣ', 'ΠΡΟΪΟΝ', 'λο\u0301γος', 'Μαι\u0308\u0301ου', 'Μαϊ\u0301ου', 'ΜΑΪΟΥ'], ['Μαϊου', 'Μαίου', 'λογος', 'Λογος', 'λόγοσ', 'ΠΡΟΙΟΝ']],
    ['Hebrew with points and a gershayim', { language: { tag: 'he', casing: 'none', direction: 'rtl', ignoreChars: '\u05b8\u05c1\u05b9\u05b4', wordChars: '\'-"״׳' }, words: ['שלום', 'צה״ל'] },
      ['שלום', 'ש\u05c1\u05b8לו\u05b9ם', 'צה״ל'], ['שלם', 'צהל']],
    ['Yiddish with letters that Unicode joins and advises against', { language: { tag: 'yi', casing: 'none' }, words: ['אַזאָ'] }, ['אַזאָ', '\ufb2eז\ufb2f'], ['אזא']],
    ['Kurdish with a joiner', { language: { tag: 'ckb', casing: 'none', ignoreChars: 'ـ\u064e' }, words: ['نامه\u200cکان', 'دڵ'] }, ['نامه\u200cکان', 'دـــڵ', 'دَڵ'], ['نامهکان']],
    ['Assamese', { language: { tag: 'as', casing: 'none' }, words: ['গড়'] }, ['গড়', 'গ\u09dc'], ['গড']],
    ['Adlam, with capitals beyond U+FFFF', { language: { tag: 'ff-Adlm', direction: 'rtl' }, words: ['𞤢𞤣𞤤𞤢𞤥'], patterns: [{ ops: [suffix('𞤫')], members: members('𞤮𞤲') }] },
      ['𞤢𞤣𞤤𞤢𞤥', '𞤀𞤣𞤤𞤢𞤥', '𞤀𞤁𞤂𞤀𞤃', '𞤌𞤲𞤫', '𞤌𞤐𞤉'], ['𞤢𞤣𞤤', '𞤀𞤁𞤂']],
    ['Zulu names', { language: { tag: 'zu' }, words: ['isiZulu'] }, ['isiZulu', 'IsiZulu', 'ISIZULU'], ['isizulu', 'Isizulu']],
    ['letters whose capitals are newer than Hunspell', { language: { tag: 'qaa' }, words: ['ʉla', 'aꞌb', 'ɓɔ'], patterns: [{ ops: [suffix('ʉ')], members: members('ta') }] },
      ['Ʉla', 'ɄLA', 'TAɄ', 'Taʉ', 'ƁƆ'], ['ula', 'TAU']],
    ['German', { language: { tag: 'de' }, words: ['Straße', 'groß'] }, ['STRASSE', 'STRAßE', 'Groß', 'GROSS'], ['Strasse', 'straße', 'gross']],
    ['Italian and French names in capitals', { language: { tag: 'it' }, words: ["Sant'Elia", "d'Artagnan"] }, ["SANT'ELIA", "D'ARTAGNAN", 'Sant’Elia', "D'Artagnan"], ["Sant'elia", 'Santelia']],
    ['Hawaiian ʻokina, however it was typed', { language: { tag: 'haw', apostrophe: 'ʻ', wordChars: 'ʻ-', edgeChars: 'ʻ' }, words: ['ʻokina', 'Hawaiʻi'] },
      ["'okina", '‘okina', 'ʻOkina', "Hawai'i", 'HAWAIʻI'], ['okina', 'Hawaii', 'Okina']],
    ['prefixes before names', { language: { tag: 'qaa' }, patterns: [{ ops: [prefix('na')], members: members('Paris') }] }, ['naParis', 'NaParis', 'NAPARIS'], ['naparis', 'Naparis']],
  ];
  it.each(cases)('%s', async (_, parts, accepted, refused) => {
    expect(await verdicts(compile(parts), [...accepted, ...refused])).toEqual({ ...all(true, ...accepted), ...all(false, ...refused) });
  });

  it('leaves marks alone that Hunspell cannot skip, and says so', () => {
    const compiled = compile({ language: { tag: 'ff-Adlm', ignoreChars: '\u0640' }, words: ['𞤢𞤣', '𞤣𞤢'] });
    expect(rows(compiled, 'IGNORE')).toEqual([]);
    expect(compiled.warnings).toEqual(['Hunspell cannot skip these marks in this language, so words typed with them get underlined (1): "\u0640"']);
    const mixed = compile({ language: { casing: 'none', ignoreChars: '\u0640' }, words: ['با', 'تا', '𞤢𞤣'] });
    expect(rows(mixed, 'IGNORE')).toEqual(['\u0640']);
    expect(wordLines(mixed)).toEqual(['با', 'تا']);
    expect(mixed.warnings[0]).toMatch(/^Left out because Hunspell loses such letters/);
  });

  it('does not count or list capitals that are only there to help Hunspell', () => {
    const compiled = compile({ words: ['ʉla', 'isiZulu'] });
    expect(compiled.stats).toEqual({ entries: 5, accepts: 2, patterns: 0 });
    expect(expandDictionary(compiled.aff, compiled.dic)).toEqual(['isiZulu', 'ʉla']);
  });
});

describe('limits', () => {
  const code = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return error instanceof DictionaryError ? error.code : error;
    }
    return 'nothing thrown';
  };

  it('writes the same files whatever order the patterns are in', () => {
    const made = project({ patterns: [{ ops: [suffix('s')], members: members('cat') }, { ops: [suffix('en')], members: members('ox') }] });
    const turned = { ...made, patterns: [...made.patterns].reverse() };
    expect(turned.patterns[0]!.id).not.toBe(made.patterns[0]!.id);
    expect(compileDictionary(turned, NO_TEXT, [])).toEqual(compileDictionary(made, NO_TEXT, []));
  });

  it('refuses more patterns than there are flags', () => {
    const many = (count: number) => () => compile({ patterns: Array.from({ length: count }, () => ({})) });
    expect(code(many(60_001))).toBe('too-many-patterns');
    expect(code(many(60_000))).toBe('nothing thrown');
  });

  it('refuses more than five million forms before making them', () => {
    const ops = Array.from({ length: 1000 }, (_, i) => suffix(`a${i}`));
    const made = project({ patterns: [{ ops, members: members(...Array.from({ length: 5000 }, (_, i) => `w${i}`)) }] });
    expect(code(() => compileDictionary(made, NO_TEXT, []))).toBe('too-many-forms');
  });
});

it('gives the same bytes in whatever order the words were decided', async () => {
  const words: Decision[] = ['ẹ́kọ̀', 'ọmọ', 'Èkó', "n'ilé", 'ʉla'].map((word) => ({ word, verdict: 'yes' }));
  const decisions: Decision[] = [...words, { word: 'oko', verdict: 'no', fix: 'ọmọ' }, { word: 'eko', verdict: 'no', fix: 'Èkó' }, { word: 'ọmọ-ọmọ', verdict: 'no' }];
  const patterns = [{ ops: [suffix('s'), prefix('a')], members: members('ọmọ', 'Èkó') }];
  const reference = compile({ decisions, patterns });
  await fc.assert(
    fc.property(fc.shuffledSubarray(decisions, { minLength: decisions.length }), (shuffled) => {
      expect(compile({ decisions: shuffled, patterns })).toEqual(reference);
    }),
  );
});
