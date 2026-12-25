import { createEngine } from '@spellseed/engine';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIXES, fixHunspell, lintHunspell, parseHunspell, type FixCode } from '../../src/hunspell/index.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (file: string | Uint8Array) => (typeof file === 'string' ? utf8(file) : file);
const text = (file: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(file);

const HEAD = 'SET UTF-8\nTRY abcdefghijklmnopqrstuvwxyzé\n';
const RULES = 'SFX A Y 2\nSFX A 0 s .\nSFX A y ies y\nPFX B Y 1\nPFX B 0 un .\n';
const DIC = '3\nword/A\nfly/A\ndo/B\n';
const ALL = ['word', 'words', 'flies', 'undo'];

async function accepted(aff: Uint8Array, dic: Uint8Array, words = ALL): Promise<string[]> {
  const engine = await createEngine(aff, dic);
  const found = words.filter((word) => engine.check(word));
  engine.dispose();
  return found;
}

/** Repairs a dictionary and asks Hunspell before and after. */
async function fix(aff: string | Uint8Array, dic: string | Uint8Array, codes?: FixCode[], words?: string[]) {
  const model = parseHunspell(bytes(aff), bytes(dic));
  const { fixed, ...files } = fixHunspell(model, codes);
  return {
    aff: text(files.aff),
    dic: text(files.dic),
    files,
    fixed: Object.fromEntries(fixed),
    before: await accepted(bytes(aff), bytes(dic), words),
    after: await accepted(files.aff, files.dic, words),
    left: lintHunspell(parseHunspell(files.aff, files.dic)).map(({ code }) => code),
  };
}

describe('fixHunspell', () => {
  it('leaves a sound dictionary alone, byte by byte', async () => {
    const { files, fixed, before } = await fix(HEAD + RULES, DIC);
    expect(files).toEqual({ aff: utf8(HEAD + RULES), dic: utf8(DIC) });
    expect(fixed).toEqual({});
    expect(before).toEqual(ALL);
  });

  // Each case spoils the dictionary in one way. Its repair must bring all words back and change nothing else.
  it.each<[what: string, code: FixCode, aff: string, dic: string, lost: string[], fixedAff: string, fixedDic: string]>([
    ['too few rules announced', 'wrong-rule-count', HEAD + RULES.replace('A Y 2', 'A Y 1'), DIC, ['flies', 'undo'], HEAD + RULES, DIC],
    ['too many rules announced', 'wrong-rule-count', HEAD + RULES.replace('A Y 2', 'A  Y\t9 # nine'), DIC, ['words', 'flies', 'undo'], HEAD + RULES.replace('A Y 2', 'A  Y\t2 # nine'), DIC],
    ['no number of rules', 'wrong-rule-count', HEAD + RULES.replace('A Y 2', 'A Y'), DIC, ['words', 'flies', 'undo'], HEAD + RULES, DIC],
    ['a comment between rules', 'interrupted-rules', HEAD + RULES.replace('SFX A y', '# for y\nSFX A y'), DIC, ['words', 'flies', 'undo'], HEAD + RULES.replace('PFX B Y', '# for y\nPFX B Y'), DIC],
    ['an empty line in a table', 'interrupted-rules', `${HEAD}MAP 2\nMAP eé\n\nMAP oó\n${RULES}`, DIC, ['words', 'flies', 'undo'], `${HEAD}MAP 2\nMAP eé\nMAP oó\n\n${RULES}`, DIC],
    ['a wrong number in a table', 'wrong-table-count', `${HEAD}MAP 1\nMAP eé\nMAP oó\n${RULES}`, DIC, ['words', 'flies', 'undo'], `${HEAD}MAP 2\nMAP eé\nMAP oó\n${RULES}`, DIC],
    ['no number in a table', 'wrong-table-count', `${HEAD}MAP eé\nMAP oó\n${RULES}`, DIC, ['words', 'flies', 'undo'], `${HEAD}MAP 2\nMAP eé\nMAP oó\n${RULES}`, DIC],
    ['a rule without its heading', 'unreadable-line', `${HEAD}SFX C 0 ed .\n${RULES}`, DIC, ['words', 'flies', 'undo'], `${HEAD}# SFX C 0 ed .\n${RULES}`, DIC],
    ['no number of words', 'missing-word-count', HEAD + RULES, DIC.slice(2), ALL, HEAD + RULES, DIC],
    ['zero words announced', 'missing-word-count', HEAD + RULES, DIC.replace('3', '0'), ALL, HEAD + RULES, DIC],
    ['far too many words announced', 'wrong-word-count', HEAD + RULES, DIC.replace('3', '90000'), ALL, HEAD + RULES, DIC],
    ['a space behind a word', 'stray-space', HEAD + RULES, DIC.replace('word/A', 'word /A'), ['word', 'words'], HEAD + RULES, DIC],
    ['a space before a word', 'stray-space', HEAD + RULES, DIC.replace('do/B', '  do/B'), ['undo'], HEAD + RULES, DIC],
  ])('repairs %s', async (_, code, aff, dic, lost, fixedAff, fixedDic) => {
    const result = await fix(aff, dic, [code]);
    expect(result.before).toEqual(ALL.filter((word) => !lost.includes(word)));
    expect(result).toMatchObject({ aff: fixedAff, dic: fixedDic, fixed: { [code]: 1 }, after: ALL, left: [] });
  });

  it('puts an unreadable line aside together with the gap it leaves', async () => {
    const { aff, after, fixed } = await fix(HEAD + RULES.replace('SFX A y', 'SFX A 0\nSFX A y'), DIC, ['unreadable-line']);
    expect(aff).toBe(HEAD + RULES.replace('PFX B Y', '# SFX A 0\nPFX B Y'));
    expect(fixed).toEqual({ 'unreadable-line': 1 });
    expect(after).toEqual(ALL);
  });

  it('sorts out groups whose rules are mixed', async () => {
    const mixed = 'SFX A Y 2\nSFX A 0 s .\nPFX B Y 1\nSFX A y ies y\nPFX B 0 un .\n';
    const { aff, before, after } = await fix(HEAD + mixed, DIC);
    expect(aff).toBe(HEAD + RULES);
    expect([before, after]).toEqual([['word'], ALL]);
  });

  it('takes a second heading for a second group', async () => {
    const rules = 'SFX A Y 3\nSFX A 0 s .\nSFX A Y 1\nSFX A y ies y\nPFX B Y 1\nPFX B 0 un .\n';
    const { aff, fixed, after } = await fix(HEAD + rules, DIC);
    expect(aff).toBe(HEAD + rules.replace('Y 3', 'Y 1'));
    expect(fixed).toEqual({ 'wrong-rule-count': 1 });
    expect(after).toEqual(ALL);
  });

  it('does not choose between two tables of the same kind', async () => {
    const { files, fixed } = await fix(`${HEAD}REP 1\nREP f ph\nREP 1\nREP n kn\n`, DIC);
    expect(text(files.aff)).toBe(`${HEAD}REP 1\nREP f ph\nREP 1\nREP n kn\n`);
    expect(fixed).toEqual({});
  });

  it('takes byte-order marks away and nothing else', async () => {
    const { aff, dic, fixed } = await fix(`\ufeff${HEAD}${RULES}`, `\ufeff${DIC}`);
    expect([aff, dic, fixed]).toEqual([HEAD + RULES, DIC, { 'byte-order-mark': 2 }]);
  });

  it('leaves out exact repetitions only, and corrects the number', async () => {
    const dic = '6\nword/A\nfly/A\tpo:noun\nfly/A\tpo:verb\ndo/B\nword\nword/A\n';
    const { dic: after, fixed } = await fix(HEAD + RULES, dic, ['duplicate-entry']);
    expect(after).toBe('5\nword/A\nfly/A\tpo:noun\nfly/A\tpo:verb\ndo/B\nword\n');
    expect(fixed).toEqual({ 'duplicate-entry': 1 });
  });

  it('finds the repetition that a stray space hides', async () => {
    const { dic, left } = await fix(HEAD + RULES, '4\nword/A\nfly/A\ndo/B\nword /A\n');
    expect(dic).toBe(DIC);
    expect(left).toEqual([]);
  });

  it('names the encoding where the files show that it is UTF-8', async () => {
    const aff = `# Authors: somebody\n\nTRY abcdefghijklmnopqrstuvwxyzé\n${RULES}`;
    const result = await fix(aff, '4\nété/A\nword/A\nfly/A\ndo/B\n', undefined, ['étés', 'words']);
    expect(result).toMatchObject({ aff: aff.replace('TRY', 'SET UTF-8\nTRY'), fixed: { 'no-encoding': 1 }, before: ['words'], after: ['étés', 'words'] });
    // "ä" in ISO 8859-1, which is what Hunspell assumes.
    const latin = await fix(`TRY abcdefghijklmnopqrstuvwxyz\n${RULES}`, Uint8Array.from([0x31, 10, 0xe4, 10]), ['no-encoding'], ['ä']);
    expect(latin).toMatchObject({ fixed: {}, before: ['ä'], after: ['ä'] });
  });

  it('teaches Hunspell to read flags beyond ASCII', async () => {
    // Both letters begin with the same byte, which is all that Hunspell sees of them without FLAG UTF-8.
    const aff = `${HEAD}SFX ű Y 1\nSFX ű 0 s .\nSFX ő Y 1\nSFX ő 0 ed .\n`;
    const result = await fix(aff, '1\nword/ű\n', undefined, ['words', 'worded']);
    expect(result).toMatchObject({
      aff: aff.replace('TRY', 'FLAG UTF-8\nTRY'), fixed: { 'flags-need-utf-8': 1 }, before: ['words', 'worded'], after: ['words'], left: ['unused-rules'],
    });
    const rare = `${HEAD}SFX \u{1f600} Y 1\nSFX \u{1f600} 0 s .\n`;
    expect((await fix(rare, '1\nword/\u{1f600}\n')).fixed).toEqual({});
  });

  it('completes the letters for suggestions', async () => {
    const suggestions = async (aff: Uint8Array | string) => {
      const engine = await createEngine(aff, DIC.replace('fly/A', 'flé/A'));
      const found = engine.suggest('fl');
      engine.dispose();
      return found;
    };
    for (const line of ['TRY abc\n', 'TRY\n', '']) {
      const { files, fixed } = await fix(`SET UTF-8\n${line}${RULES}`, DIC.replace('fly/A', 'flé/A'), ['missing-from-try']);
      expect(fixed).toEqual({ 'missing-from-try': 1 });
      const [, letters = ''] = /^TRY (.+)$/m.exec(text(files.aff))!;
      expect([...letters].sort().join('')).toBe(line === 'TRY abc\n' ? 'abcdflorwé' : 'dflorwé');
      expect(await suggestions(files.aff)).toContain('flé');
    }
  });

  it('works in an old encoding and keeps line ends', async () => {
    const latin = (all: string) => Uint8Array.from(all, (char) => char.charCodeAt(0));
    const aff = latin(`SET ISO8859-1\r\n${RULES.replace('A Y 2', 'A Y 3').replaceAll('\n', '\r\n')}`);
    const dic = latin('9\r\nété /A\r\nword/A\r\nfly/A\r\ndo/B\r\n');
    const { files, fixed, after } = await fix(aff, dic, ['wrong-rule-count', 'stray-space', 'wrong-word-count'], [...ALL, 'étés']);
    expect(files.aff).toEqual(latin(`SET ISO8859-1\r\n${RULES.replaceAll('\n', '\r\n')}`));
    expect(files.dic).toEqual(latin('4\r\nété/A\r\nword/A\r\nfly/A\r\ndo/B\r\n'));
    expect(fixed).toEqual({ 'wrong-rule-count': 1, 'stray-space': 1, 'wrong-word-count': 1 });
    expect(after).toEqual([...ALL, 'étés']);
  });

  it('brings everything back whatever was damaged, and has nothing left to do then', async () => {
    const groups = [['SFX A', '0 s .', 'y ies y'], ['PFX B', '0 un .'], ['SFX C', '0 ed .', '0 ing .', 'y ied y']] as const;
    const damage = fc.record({
      counts: fc.array(fc.option(fc.nat(9)), { minLength: 4, maxLength: 4 }),
      gaps: fc.array(fc.constantFrom('', '# comment', '\n', 'SFX Q 0'), { minLength: 7, maxLength: 7 }),
      wordCount: fc.option(fc.nat(100_000)),
      spaces: fc.array(fc.constantFrom('', ' ', '  '), { minLength: 3, maxLength: 3 }),
      again: fc.boolean(),
      mark: fc.boolean(),
    });
    const words = ['word', 'words', 'worded', 'wording', 'flies', 'flied', 'undo', 'undone', 'fly'];
    await fc.assert(fc.asyncProperty(damage, async ({ counts, gaps, wordCount, spaces: [a = '', b = '', c = ''], again, mark }) => {
      let gap = 0;
      const between = () => (gaps[gap++] ? `${gaps[gap - 1]}\n` : '');
      const rules = groups.map(([name, ...rows], i) => [`${name} Y ${counts[i] ?? rows.length}\n`, ...rows.map((row) => `${between()}${name} ${row}\n`)].join(''));
      const aff = `${mark ? '\ufeff' : ''}SET UTF-8\n${rules.join('')}MAP ${counts[3] ?? 1}\nMAP eé\n`;
      const dic = `${wordCount === null ? '' : `${wordCount}\n`}word${a}/AC\n${b}fly/AC\ndo${c}/B\n${again ? 'word/AC\n' : ''}`;
      const once = fixHunspell(parseHunspell(utf8(aff), utf8(dic)));
      expect(await accepted(once.aff, once.dic, words)).toEqual(words.filter((word) => word !== 'undone'));
      const twice = fixHunspell(parseHunspell(once.aff, once.dic));
      expect([...twice.fixed]).toEqual([]);
      const open = lintHunspell(parseHunspell(once.aff, once.dic)).filter(({ code }) => (FIXES as readonly string[]).includes(code));
      expect(open).toEqual([]);
    }), { numRuns: 150 });
  });
});
