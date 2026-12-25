import { describe, expect, it } from 'vitest';
import { repairCalls } from '../src/worker/calls/repair.ts';
import type { Context } from '../src/worker/context.ts';
import type { Changes } from '../src/worker/dictionary.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const read = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const context = { progress: async () => {} } as unknown as Context;

/** Rules that Hunspell reads only up to the first, because the number says so. "omo" is there twice. */
const AFF = 'SET UTF-8\nTRY abdeiklmnortu\nSFX A Y 1\nSFX A 0 kunrin .\nSFX A 0 binrin .\n';
const DIC = '4\nomo/A\nile\nomo/A\nbata\n';

let id = 0;
function open(aff = AFF, dic = DIC) {
  const files = { id: ++id, aff: utf8(aff), dic: utf8(dic) };
  repairCalls.keepDictionary(context, files);
  const about = (changes: Partial<Changes> = {}) => ({ dictionary: files.id, changes: { fixes: [], add: [], remove: [], ...changes }, tag: 'yo' });
  return { files, about };
}

describe('a dictionary under repair', () => {
  it('groups what is wrong and says what the program can put right', async () => {
    const { about } = open();
    const { open: issues, done, isChanged, entries, rules, language } = await repairCalls.dictionaryFacts(context, about());
    expect({ entries, rules, done, isChanged, tag: language.tag }).toEqual({ entries: 4, rules: 2, done: [], isChanged: { aff: false, dic: false }, tag: 'yo' });
    expect(issues.map(({ code, severity, count, fixable }) => [code, severity, count, fixable])).toEqual([
      ['wrong-rule-count', 'error', 1, 1],
      ['duplicate-entry', 'warning', 1, 1],
    ]);
    const after = await repairCalls.dictionaryFacts(context, about({ fixes: ['wrong-rule-count'] }));
    expect(after.open.map(({ code }) => code)).toEqual(['duplicate-entry']);
    expect(after.done).toEqual([{ code: 'wrong-rule-count', places: 1 }]);
    expect(after.isChanged).toEqual({ aff: true, dic: false });
  });

  it('counts all places of a mistake, also those it does not list', async () => {
    const words = Array.from({ length: 150 }, (_, index) => `e\u0301${'a'.repeat(index)}`);
    const { about } = open('SET UTF-8\nTRY ae\u0301\n', `150\n${words.join('\n')}\n`);
    const group = (await repairCalls.dictionaryFacts(context, about())).open.find(({ code }) => code === 'not-nfc')!;
    expect([group.count, group.places.length, group.fixable]).toEqual([150, 100, 0]);
  });

  it('asks real Hunspell before and after', async () => {
    const { about } = open();
    const effect = await repairCalls.repairEffect(context, about({ fixes: ['wrong-rule-count'], add: ['tuntun'] }));
    expect(effect.after).toBe(effect.tried);
    expect(effect.before).toBeLessThan(effect.after);
    expect(await repairCalls.repairEffect(context, about())).toEqual({ ...effect, after: effect.before });
    const words = ['omobinrin', 'tuntun', 'ile'];
    expect(await repairCalls.checkFresh(context, { ...about(), words })).toEqual([false, false, true]);
    expect(await repairCalls.checkFresh(context, { ...about({ fixes: ['wrong-rule-count'], add: ['tuntun'], remove: ['ile'] }), words })).toEqual([true, true, false]);
  });

  it('does not say "removed" of a word that Hunspell still accepts', async () => {
    const { about } = open('SET UTF-8\nIGNORE \u064b\n', '3\nfoo-\nfoo\nكتاب\n');
    const words = ['foo-', 'كتاب\u064b'];
    const { notes } = await repairCalls.dictionaryFacts(context, about({ remove: words }));
    expect(notes.map(({ code }) => code)).toEqual(['forbidden', 'removed']);
    expect(await repairCalls.checkFresh(context, { ...about({ remove: words }), words: [...words, 'foo'] })).toEqual([false, false, true]);
  });

  it('measures a text and says what was gained and lost', async () => {
    const { about } = open();
    repairCalls.keepText(context, { id: 1, text: 'Omobinrin ile. Omobinrin tuntun bata, tuntun, tuntun.' });
    const audit = await repairCalls.auditFresh(context, { ...about(), text: 1 });
    expect(audit).toMatchObject({ textWords: 7, distinctWords: 4, unknownCount: 2, gained: 0, lost: 0 });
    expect(audit!.unknown).toEqual([{ word: 'tuntun', count: 3 }, { word: 'Omobinrin', count: 2 }]);
    const changed = await repairCalls.auditFresh(context, { ...about({ fixes: ['wrong-rule-count'], remove: ['bata'] }), text: 1 });
    expect(changed).toMatchObject({ unknownCount: 2, gained: 1, lost: 1 });
    repairCalls.keepText(context, { id: 2, text: '1, 2, 3' });
    expect(await repairCalls.auditFresh(context, { ...about(), text: 2 })).toBeNull();
  });

  it('writes only what changed', async () => {
    const { files, about } = open();
    const given = [{ name: 'yo.aff', bytes: files.aff }, { name: 'yo.dic', bytes: files.dic }];
    const pkg = repairCalls.readDictionary(context, { files: given });
    const [aff, dic] = await repairCalls.writeDictionary(context, { ...about({ add: ['tuntun'] }), pkg, found: pkg.dictionaries[0]! });
    expect(read(aff!.bytes)).toBe(AFF);
    expect(read(dic!.bytes).split('\n').filter((line) => !DIC.split('\n').includes(line))).toEqual(['5', 'tuntun']);
  });

  it('says what has to be sent again after the worker was replaced', async () => {
    const { about } = open();
    expect(() => repairCalls.dictionaryFacts(context, { ...about(), dictionary: 999 })).toThrow(expect.objectContaining({ code: 'not-kept', path: 'dictionary' }));
    await expect(repairCalls.auditFresh(context, { ...about(), text: 999 })).rejects.toMatchObject({ code: 'not-kept', path: 'text' });
  });

  describe('that does not name its encoding', () => {
    const inBytes = (text: string, letters: Record<string, number>) => Uint8Array.from([...text], (char) => letters[char] ?? char.charCodeAt(0));
    function openBytes(aff: string, dic: Uint8Array) {
      const files = { id: ++id, aff: utf8(aff), dic };
      repairCalls.keepDictionary(context, files);
      const about = (changes: Partial<Changes> = {}) => ({ dictionary: files.id, changes: { fixes: [], add: [], remove: [], ...changes }, tag: undefined });
      return { files, about };
    }
    const FRENCH = inBytes('3\nété/A\ncafé\nmot\n', { 'é': 0xe9 });

    it('shows its words in every reading, and takes the one somebody recognises', async () => {
      const { files, about } = openBytes('# Mine\nTRY aetofcms\nSFX A Y 1\nSFX A 0 s .\n', FRENCH);
      const facts = await repairCalls.dictionaryFacts(context, about());
      expect(facts.open.find(({ code }) => code === 'no-encoding')).toMatchObject({ fixable: 0 });
      expect(facts.readings[0]).toEqual({ encoding: 'ISO8859-1', words: ['été', 'café'] });
      expect(facts.readings.map(({ words }) => words[1])).toContain('cafй');

      const named = await repairCalls.dictionaryFacts(context, about({ encoding: 'ISO8859-1' }));
      expect(named.open.map(({ code }) => code)).not.toContain('no-encoding');
      expect(named).toMatchObject({ readings: [], done: [{ code: 'no-encoding', places: 1 }], isChanged: { aff: true, dic: false } });
      const given = [{ name: 'fr.aff', bytes: files.aff }, { name: 'fr.dic', bytes: files.dic }];
      const pkg = repairCalls.readDictionary(context, { files: given });
      const [aff, dic] = await repairCalls.writeDictionary(context, { ...about({ encoding: 'ISO8859-1' }), pkg, found: pkg.dictionaries[0]! });
      expect(read(aff!.bytes)).toBe('# Mine\nSET ISO8859-1\nTRY aetofcms\nSFX A Y 1\nSFX A 0 s .\n');
      expect(dic!.bytes).toEqual(FRENCH);
      expect(await repairCalls.checkFresh(context, { ...about({ encoding: 'ISO8859-1', add: ['noël'] }), words: ['étés', 'noël'] })).toEqual([true, true]);
    });

    it('puts the likely ones first, and works with every one of them', async () => {
      const text = '4\nдом\nшкола\nжизнь\nщука\n';
      const { about } = openBytes('TRY abc\n', inBytes(text, Object.fromEntries([...new Set(text)].filter((char) => char > '~').map((char) => [char, char.charCodeAt(0) - 0x430 + 0xe0]))));
      const { readings } = await repairCalls.dictionaryFacts(context, about());
      expect(readings.slice(0, 4).map(({ encoding }) => encoding)).toContain('microsoft-cp1251');
      const words = ['школа', 'жизнь'];
      expect(await repairCalls.checkFresh(context, { ...about({ encoding: 'microsoft-cp1251' }), words })).toEqual([true, true]);
      for (const { encoding, words: seen } of readings) {
        expect(await repairCalls.checkFresh(context, { ...about({ encoding }), words: seen.slice(0, 1) }), encoding).toEqual([true]);
      }
    });

    it('asks nothing when the bytes tell', async () => {
      const { about } = openBytes('TRY abc\n', utf8('1\nété\n'));
      expect(await repairCalls.dictionaryFacts(context, about())).toMatchObject({ readings: [], open: expect.arrayContaining([expect.objectContaining({ code: 'no-encoding', fixable: 1 })]) });
    });
  });
});
