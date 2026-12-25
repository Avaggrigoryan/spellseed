import { describe, expect, it } from 'vitest';
import { languageOfDictionary, parseHunspell, readDictionaryPackage, readZip, writeDictionaryPackage, writeZip } from '../../src/index.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);
const zip = (name: string, files: Record<string, string>) => ({ name, bytes: writeZip(Object.entries(files)) });
const loose = (...names: string[]) => names.map((name) => ({ name, bytes: utf8(name) }));
const AFF = 'SET UTF-8\n';
const changed = { aff: utf8('SET UTF-8\nTRY a\n'), dic: utf8('1\na\n') };

const node = (name: string, places: string, locales: string) =>
  `<node oor:name="${name}" oor:op="fuse"><prop oor:name="Locations" oor:type="oor:string-list"><value>${places}</value></prop>` +
  `<prop oor:name="Format" oor:type="xs:string"><value>DICT_SPELL</value></prop><prop oor:name="Locales" oor:type="oor:string-list"><value>${locales}</value></prop></node>`;

describe('readDictionaryPackage', () => {
  it('takes two files in any order, whatever case their endings have', () => {
    const { kind, name, dictionaries } = readDictionaryPackage(loose('hy_AM.DIC', 'hy_AM.aff', 'README.txt'));
    expect({ kind, name }).toEqual({ kind: 'files', name: 'hy_AM' });
    expect(dictionaries).toEqual([{ name: 'hy_AM', aff: 'hy_AM.aff', dic: 'hy_AM.DIC', tag: 'hy-AM' }]);
  });

  it('puts two files together that were renamed apart', () => {
    expect(readDictionaryPackage(loose('rules (1).aff', 'yo.dic')).dictionaries).toEqual([{ name: 'yo', aff: 'rules (1).aff', dic: 'yo.dic', tag: 'yo' }]);
  });

  it('finds all dictionaries of an extension for LibreOffice, and leaves hyphenation out', () => {
    const { kind, name, dictionaries } = readDictionaryPackage([zip('dict-fr.oxt', {
      'META-INF/manifest.xml': '<x/>', 'description.xml': '<x/>',
      'dictionaries.xcu': node('A', '%origin%/fr.aff %origin%/fr-classique.dic', 'fr-FR fr-BE') + node('B', '%origin%/hyph_fr.dic', 'fr-FR'),
      'fr.aff': AFF, 'fr-classique.dic': '1\na\n', 'hyph_fr.dic': 'x', 'other/oc.aff': AFF, 'other/oc.dic': '1\na\n', '__MACOSX/other/oc.dic': 'x',
    })]);
    expect({ kind, name }).toEqual({ kind: 'oxt', name: 'dict-fr.oxt' });
    expect(dictionaries).toEqual([
      { name: 'fr-classique', aff: 'fr.aff', dic: 'fr-classique.dic', tag: 'fr-FR' },
      { name: 'oc', aff: 'other/oc.aff', dic: 'other/oc.dic', tag: 'oc' },
    ]);
  });

  it('takes the language from a Firefox add-on, and does without when its manifest is damaged', () => {
    const files = { 'dictionaries/index.aff': AFF, 'dictionaries/index.dic': '1\na\n' };
    const manifest = JSON.stringify({ dictionaries: { 'az-Arab': 'dictionaries/index.dic' } });
    expect(readDictionaryPackage([zip('a.xpi', { ...files, 'manifest.json': manifest })])).toMatchObject({ kind: 'xpi', dictionaries: [{ name: 'index', tag: 'az-Arab' }] });
    expect(readDictionaryPackage([zip('a.xpi', { ...files, 'manifest.json': '{' })]).dictionaries).toEqual([
      { name: 'index', aff: 'dictionaries/index.aff', dic: 'dictionaries/index.dic' },
    ]);
  });

  it.each([
    [loose('a.aff'), 'no-word-file'],
    [loose('a.dic'), 'no-affix-file'],
    [loose('a.txt'), 'no-dictionary'],
    [loose('a.aff', 'b.aff', 'c.dic'), 'no-dictionary'],
    [[zip('a.zip', { 'readme.txt': 'x' })], 'no-dictionary'],
  ])('says what is missing', (files, code) => {
    expect(() => readDictionaryPackage(files)).toThrow(expect.objectContaining({ code }));
  });
});

describe('writeDictionaryPackage', () => {
  const others = { 'dictionaries/yo.aff': AFF, 'dictionaries/yo.dic': '1\na\n', 'license.txt': 'GPL', 'META-INF/manifest.xml': '<x/>' };

  it('gives loose files back under their names', () => {
    const pkg = readDictionaryPackage(loose('yo.aff', 'yo.dic'));
    expect(writeDictionaryPackage(pkg, pkg.dictionaries[0]!, changed)).toEqual([{ name: 'yo.aff', bytes: changed.aff }, { name: 'yo.dic', bytes: changed.dic }]);
  });

  it('keeps everything else of an extension for LibreOffice', () => {
    const pkg = readDictionaryPackage([zip('yo.oxt', { ...others, 'description.xml': '<x/>' })]);
    const [file] = writeDictionaryPackage(pkg, pkg.dictionaries[0]!, changed);
    expect(file!.name).toBe('yo.oxt');
    const files = readZip(file!.bytes);
    expect(Object.fromEntries([...files].map(([name, bytes]) => [name, text(bytes)]))).toEqual({
      ...others, 'description.xml': '<x/>', 'dictionaries/yo.aff': text(changed.aff), 'dictionaries/yo.dic': text(changed.dic),
    });
  });

  it('takes the signature out of a Firefox add-on', () => {
    const pkg = readDictionaryPackage([zip('yo.xpi', { ...others, 'manifest.json': '{}', 'META-INF/mozilla.rsa': 'x' })]);
    const [file] = writeDictionaryPackage(pkg, pkg.dictionaries[0]!, changed);
    expect([...readZip(file!.bytes).keys()]).toEqual(['dictionaries/yo.aff', 'dictionaries/yo.dic', 'license.txt', 'manifest.json']);
  });
});

describe('languageOfDictionary', () => {
  const of = (aff: string, words: string[], tag?: string) => languageOfDictionary(parseHunspell(utf8(`SET UTF-8\n${aff}`), utf8(`${words.length}\n${words.join('\n')}\n`)), tag);

  it('believes the tag about the language and the words about the script', () => {
    expect(of('', ['ev', 'göl'], 'tr-TR')).toMatchObject({ tag: 'tr', casing: 'turkic' });
    expect(of('', ['китоб'], 'uz-UZ')).toMatchObject({ tag: 'uz-Cyrl-UZ' });
    expect(of('LANG tr_TR\n', ['ev'], 'ku')).toMatchObject({ tag: 'ku', casing: 'turkic' });
    expect(of('LANG az_AZ\n', ['ev'])).toMatchObject({ tag: 'az', casing: 'turkic' });
    expect(of('', ['ուն'])).toMatchObject({ tag: 'und-Armn', casing: 'default' });
    expect(of('', ['كتاب'], 'index')).toMatchObject({ tag: 'und-Arab', direction: 'rtl' });
    expect(of('', [])).toMatchObject({ tag: 'und-Latn' });
  });

  it('uses the apostrophe of the dictionary, and its other signs inside words', () => {
    expect(of('', ['c\u2019est', 'eau'], 'fr')).toMatchObject({ apostrophe: '\u2019', wordChars: '\u2019-' });
    expect(of('', ['eau'], 'fr')).toMatchObject({ apostrophe: "'", wordChars: "'-" });
    expect(of("WORDCHARS -'\u00b7.0123\n", ['col\u00b7legi'], 'pms').wordChars).toBe("'-\u00b7");
  });

  it('keeps vowel signs that the dictionary spells', () => {
    const [plain, pointed] = ['كتاب', 'كِتاب'];
    expect(of('', [plain], 'ar').ignoreChars).toContain('\u0650');
    expect(of('', [pointed], 'ar').ignoreChars).not.toContain('\u0650');
  });
});
