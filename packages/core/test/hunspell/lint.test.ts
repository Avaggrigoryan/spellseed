import { describe, expect, it } from 'vitest';
import { lintHunspell, parseHunspell, type LintCode } from '../../src/hunspell/index.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const lint = (aff: string, dic: string) => lintHunspell(parseHunspell(utf8(aff), utf8(dic)));

const AFF = 'SET UTF-8\nTRY abcdefghijklmnopqrstuvwxyz\nSFX A Y 1\nSFX A y ies y\n';
const DIC = '2\nfly/A\nword\n';

describe('lintHunspell', () => {
  it('is silent about a sound dictionary', () => expect(lint(AFF, DIC)).toEqual([]));

  // Each case spoils the sound dictionary in one way and gives the one complaint that must come of it.
  it.each<[code: LintCode, severity: string, aff: string, dic: string, file: string, line: number | null, text: string]>([
    ['no-encoding', 'warning', AFF.replace('SET UTF-8\n', ''), DIC, 'aff', null, 'ISO8859-1'],
    ['byte-order-mark', 'warning', `\ufeff${AFF}`, DIC, 'aff', 1, 'invisible'],
    ['byte-order-mark', 'warning', AFF, `\ufeff${DIC}`, 'dic', 1, 'invisible'],
    ['unreadable-line', 'error', `${AFF}PFX B 0 un .\n`, DIC, 'aff', 5, '"PFX B 0 un ."'],
    ['wrong-rule-count', 'error', AFF.replace('A Y 1', 'A Y 3'), DIC, 'aff', 3, 'SFX A announces 3 rules, but 1 follow.'],
    ['wrong-table-count', 'error', `${AFF}REP 2\nREP f ph\n`, DIC, 'aff', 5, 'REP announces 2 lines, but 1 follow.'],
    ['wrong-table-count', 'error', `${AFF}REP f ph\nREP n kn\n`, DIC, 'aff', 5, 'REP announces no number of lines, but 2 follow.'],
    ['wrong-rule-count', 'error', `${AFF.replace('Y 1', 'Y')}`, DIC, 'aff', 3, 'SFX A announces no number of rules, but 1 follow.'],
    ['interrupted-rules', 'error', AFF.replace('Y 1\n', 'Y 1\n# comment\n'), DIC, 'aff', 4, 'between the rules of SFX A'],
    ['interrupted-rules', 'error', `${AFF}MAP 2\nMAP eé\n\nMAP oó\n`, DIC, 'aff', 7, 'between the lines of MAP'],
    ['impossible-rule', 'warning', AFF.replace('y ies y', 'y ies [^y]'), DIC, 'aff', 4, 'can never apply'],
    ['impossible-rule', 'warning', `${AFF}PFX A Y 1\nPFX A ab c a[^b]\n`, DIC, 'aff', 6, 'can never apply'],
    ['unused-rules', 'note', `${AFF}PFX B Y 1\nPFX B 0 un .\n`, DIC, 'aff', 5, 'No word uses the rules PFX B.'],
    ['undefined-flag', 'warning', AFF, '2\nfly/AQ\nword/Q\n', 'dic', 2, 'The flag "Q" of "fly" is not explained in the affix file. It is used 2 times.'],
    ['undefined-flag', 'warning', AFF.replace('ies y', 'ies/Q y'), DIC, 'aff', 4, 'The flag "Q" of "ies"'],
    ['missing-word-count', 'error', AFF, 'zero\nfly/A\n', 'dic', 1, 'must be the number of words'],
    ['missing-word-count', 'error', AFF, '0\nfly/A\n', 'dic', 1, 'must be the number of words'],
    ['wrong-word-count', 'warning', AFF, DIC.replace('2', '7'), 'dic', 1, 'The first line says 7 words, but there are 2.'],
    ['wrong-word-count', 'error', AFF, DIC.replace('2', '90000'), 'dic', 1, 'may not load the list at all'],
    ['duplicate-entry', 'warning', AFF, '3\nfly/A\nword\nfly/A\n', 'dic', 4, '"fly/A" is already in line 2.'],
    ['stray-space', 'error', AFF, '3\nfly/A\nword\nother \n', 'dic', 4, '"other"'],
    ['not-nfc', 'warning', AFF, '3\nfly/A\nword\nnae\u0308h\n', 'dic', 4, 'separate accents'],
    ['mixed-scripts', 'warning', AFF, '3\nfly/A\nword\nw\u043erd\n', 'dic', 4, 'Cyrl and Latn'],
    ['missing-from-try', 'note', AFF.replace('defgh', ''), DIC, 'aff', 2, 'TRY lacks letters, so mistakes with these letters get fewer suggestions: df'],
    ['missing-from-try', 'note', AFF.replace(/TRY.*\n/, ''), '1\nfly/A\n', 'aff', null, 'There is no TRY line'],
  ])('finds %s (%s)', (code, severity, aff, dic, file, line, text) => {
    // The Cyrillic letter is, rightly, missing from TRY as well.
    const issues = lint(aff, dic).filter((issue) => issue.code === code || issue.code !== 'missing-from-try');
    expect(issues).toEqual([{ severity, code, file, line, text: expect.stringContaining(text), values: expect.any(Object) }]);
  });

  it('misses no letters that only words have which Hunspell never suggests', () => {
    const special = `${AFF}FORBIDDENWORD Y\nSUBSTANDARD Z\n`;
    expect(lint(special, '4\nfly/A\nword\nnæ/Y\nœuf/Z\n')).toEqual([]);
    expect(lint(special, '3\nfly/A\nword\nnæ\n').map(({ code }) => code)).toEqual(['missing-from-try']);
  });

  it('gives what the texts name, for programs that say it in another language', () => {
    const values = (aff: string, dic: string, code: LintCode) => lint(aff, dic).find((issue) => issue.code === code)?.values;
    expect(values(AFF.replace('A Y 1', 'A Y 3'), DIC, 'wrong-rule-count')).toEqual({ name: 'SFX A', declared: 3, found: 1 });
    expect(values(AFF, '9\nfly/AQ\nw\u043erd/Q\nfly/QA\n', 'wrong-word-count')).toEqual({ declared: 9, found: 3 });
    expect(values(AFF, '2\nfly/AQ\nword/Q\n', 'undefined-flag')).toEqual({ flag: 'Q', text: 'fly', found: 2 });
    expect(values(AFF, '3\nfly/A\nword\nfly/A\n', 'duplicate-entry')).toEqual({ text: 'fly/A', otherLine: 2 });
    expect(values(AFF, '1\nw\u043erd/A\n', 'mixed-scripts')).toEqual({ text: 'w\u043erd', scripts: ['Cyrl', 'Latn'] });
  });

  it('knows flags from directives and from patterns for compounds', () => {
    const special = 'ONLYINCOMPOUND x\nCOMPOUNDBEGIN y\nKEEPCASE z\nCOMPOUNDRULE 1\nCOMPOUNDRULE n*mp?\nCHECKCOMPOUNDPATTERN 1\nCHECKCOMPOUNDPATTERN o/r /s\n';
    expect(lint(AFF + special, '2\nfly/Axyznmprs\nword\n')).toEqual([]);
    const long = AFF.replace('TRY', 'FLAG long\nTRY').replaceAll('SFX A', 'SFX Aa');
    expect(lint(`${long}COMPOUNDRULE 1\nCOMPOUNDRULE (n1)*(m2)?\n`, '2\nfly/Aan1m2\nword\n')).toEqual([]);
  });

  it('does not take different notes or flags for a double entry', () => {
    expect(lint(AFF, '4\nfly/A po:verb\nfly/A po:noun\nfly\nword\n')).toEqual([]);
    expect(lint(`${AFF}PFX B Y 1\nPFX B 0 un .\n`, '3\nfly/AB\nfly/BA\nword\n').map(({ code }) => code)).toEqual(['duplicate-entry']);
  });

  it('warns of flags beyond ASCII that Hunspell reads byte by byte', () => {
    const aff = AFF.replaceAll('SFX A', 'SFX ű');
    expect(lint(aff, DIC.replace('/A', '/ű')).map(({ code }) => code)).toEqual(['flags-need-utf-8']);
    expect(lint(aff.replace('TRY', 'FLAG UTF-8\nTRY'), DIC.replace('/A', '/ű'))).toEqual([]);
  });

  it('finds lines that are not in the encoding they claim', () => {
    const issues = lintHunspell(parseHunspell(utf8(AFF), Uint8Array.from([0x32, 10, 0x66, 0xfc, 0x72, 10, 0x66, 0x6c, 0x79, 0x2f, 0x41, 10])));
    expect(issues).toEqual([{ severity: 'error', code: 'not-decodable', file: 'dic', line: 2, text: expect.stringContaining('do not exist in the encoding'), values: { text: 'f\ufffdr' } }]);
  });

  it('puts the gravest first and keeps the report short', () => {
    const words = Array.from({ length: 250 }, (_, i) => `e\u0301${i}`);
    const issues = lint(`${AFF}REP 2\nREP a b\n`, `9\nfly/A\n${words.join('\n')}\n`).filter(({ code }) => code !== 'missing-from-try');
    expect(issues[0]?.code).toBe('wrong-table-count');
    expect(issues[1]?.code).toBe('wrong-word-count');
    expect(issues.filter(({ code }) => code === 'not-nfc')).toHaveLength(101);
    expect(issues.at(-1)).toEqual({ severity: 'warning', code: 'not-nfc', file: 'dic', line: null, text: '150 more of this kind.', values: { more: 150 } });
  });

  it('spells i, İ, ı and I the Turkish way when the dictionary does', () => {
    const turkish = 'SET UTF-8\nLANG tr_TR\nTRY iılk\n';
    expect(lint(turkish, '2\nILIK\nİlk\n')).toEqual([]);
  });
});
