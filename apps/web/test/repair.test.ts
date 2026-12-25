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
  it('groups what is wrong and says what the program can put right', () => {
    const { about } = open();
    const { open: issues, done, isChanged, entries, rules, language } = repairCalls.dictionaryFacts(context, about());
    expect({ entries, rules, done, isChanged, tag: language.tag }).toEqual({ entries: 4, rules: 2, done: [], isChanged: { aff: false, dic: false }, tag: 'yo' });
    expect(issues.map(({ code, severity, count, fixable }) => [code, severity, count, fixable])).toEqual([
      ['wrong-rule-count', 'error', 1, 1],
      ['duplicate-entry', 'warning', 1, 1],
    ]);
    const after = repairCalls.dictionaryFacts(context, about({ fixes: ['wrong-rule-count'] }));
    expect(after.open.map(({ code }) => code)).toEqual(['duplicate-entry']);
    expect(after.done).toEqual([{ code: 'wrong-rule-count', places: 1 }]);
    expect(after.isChanged).toEqual({ aff: true, dic: false });
  });

  it('counts all places of a mistake, also those it does not list', () => {
    const words = Array.from({ length: 150 }, (_, index) => `e\u0301${'a'.repeat(index)}`);
    const { about } = open('SET UTF-8\nTRY ae\u0301\n', `150\n${words.join('\n')}\n`);
    const group = repairCalls.dictionaryFacts(context, about()).open.find(({ code }) => code === 'not-nfc')!;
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

  it('writes only what changed', () => {
    const { files, about } = open();
    const given = [{ name: 'yo.aff', bytes: files.aff }, { name: 'yo.dic', bytes: files.dic }];
    const pkg = repairCalls.readDictionary(context, { files: given });
    const [aff, dic] = repairCalls.writeDictionary(context, { ...about({ add: ['tuntun'] }), pkg, found: pkg.dictionaries[0]! });
    expect(read(aff!.bytes)).toBe(AFF);
    expect(read(dic!.bytes).split('\n').filter((line) => !DIC.split('\n').includes(line))).toEqual(['5', 'tuntun']);
  });

  it('says what has to be sent again after the worker was replaced', async () => {
    const { about } = open();
    expect(() => repairCalls.dictionaryFacts(context, { ...about(), dictionary: 999 })).toThrow(expect.objectContaining({ code: 'not-kept', path: 'dictionary' }));
    await expect(repairCalls.auditFresh(context, { ...about(), text: 999 })).rejects.toMatchObject({ code: 'not-kept', path: 'text' });
  });
});
