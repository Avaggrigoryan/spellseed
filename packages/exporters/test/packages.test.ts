import { readZip, type Project } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import {
  allPackages, defaultGeckoId, isDeviceName, isGeckoId, MAX_LISTED, toHunspellZip, toKeymanTsv, toOxt, toReportJson, toWordList, toXpi, type PackageFile, type PackageInput,
} from '../src/index.ts';
import { fixtures, input, usable } from './fixtures.ts';

const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);
const unzip = (file: PackageFile): Record<string, string> => Object.fromEntries([...readZip(file.bytes)].map(([path, bytes]) => [path, text(bytes)]));
const manifest = (value: PackageInput, options?: Parameters<typeof toXpi>[1]) => JSON.parse(unzip(toXpi(value, options))['manifest.json']!) as Record<string, any>;

const source = (more: Partial<Project['sources'][number]>): Project['sources'][number] =>
  ({ id: 's', title: 'Papur Bro', shareText: true, sha256: '', words: 1200, ...more });

it.each([true, false])('no package tells who gave permission for a text, also when the text is shared: %s', (shareText) => {
  const value = input(fixtures.cy);
  value.project.sources = [source({ author: 'Golygyddion', licence: 'CC-BY-4.0', permission: 'Megan said yes on the phone, 01970 000000', shareText, text: 'Mae hen wlad.' })];
  const files = allPackages(value);
  expect(files).toHaveLength(7);
  for (const { name, bytes } of files) {
    const contents = /\.(oxt|xpi|zip)$/.test(name) ? Object.values(unzip({ name, mime: '', bytes })) : [text(bytes)];
    expect(contents.join('\n'), name).not.toMatch(/Megan|01970/);
    if (/\.(oxt|xpi|zip|html)$/.test(name)) expect(contents.join('\n'), name).toContain('Golygyddion');
  }
});

describe('every archive', () => {
  const archives = { toHunspellZip, toOxt, toXpi };

  it.each(Object.entries(archives))('%s holds the dictionary, its licence, credits, report card and instructions', (_, build) => {
    const value = input(fixtures.cy);
    value.project.sources = [source({ author: 'Golygyddion', licence: 'CC-BY-4.0', permission: 'Given by the editors in 2025' })];
    const files = unzip(build(value));
    const at = (name: string): string => files[Object.keys(files).find((path) => path.endsWith(name))!]!;
    expect(at('cy.aff')).toBe(value.compiled.aff);
    expect(at('cy.dic')).toBe(value.compiled.dic);
    expect(files['LICENSE.txt']).toContain('Creative Commons Attribution 4.0\nhttps://creativecommons.org/licenses/by/4.0/');
    expect(files['SOURCES.txt']).toContain('- Papur Bro\n  Author: Golygyddion\n  Licence of the text: CC-BY-4.0\n  Words: 1200\n');
    expect(JSON.parse(files['report.json']!)).toEqual(usable);
    expect(files['README.txt']).toContain('Welsh words\n===========\nLanguage: Cymraeg (Welsh), cy\nVersion 1.2.0, 2026-03-01');
    expect(files['README.txt']).toContain('it knows about 94 of 100 words');
    expect(files['README.txt']).toContain('An underlined word is not a wrong word.');
    expect(files['README.txt']).not.toMatch(/draft/i);
  });

  it.each(Object.entries(archives))('%s says inside and in its name that it is a draft', (_, build) => {
    for (const report of [null, { ...usable, grade: 'draft' as const }, { ...usable, grade: 'not-enough-text' as const, textWords: 900 }]) {
      const file = build(input(fixtures.cy, { report }));
      expect(file.name).toMatch(/^cy-(spelling|hunspell)-1\.2\.0-draft\.(zip|oxt|xpi)$/);
      expect(unzip(file)['README.txt']).toContain('DRAFT. This dictionary is not finished.');
    }
    expect(unzip(build(input(fixtures.cy, { report: null })))['README.txt']).toContain('It has not been measured');
    expect(unzip(build(input(fixtures.cy, { report: null })))['report.json']).toBeUndefined();
    expect(unzip(build(input(fixtures.cy, { report: { ...usable, grade: 'draft' } })))['report.json']).toBeDefined();
    expect(unzip(build(input(fixtures.cy, { report: { ...usable, grade: 'not-enough-text' } })))['report.json']).toBeUndefined();
  });

  it.each(Object.entries(archives))('%s gives the same bytes for the same input', (_, build) => {
    expect(build(input(fixtures.azeri)).bytes).toEqual(build(input(fixtures.azeri)).bytes);
  });

  it.each(Object.entries(archives))('%s can be unpacked on Windows when the language code is a name of a device there', (_, build) => {
    const value = input(fixtures.cy);
    value.project.language = { ...value.project.language, tag: 'con' };
    const files = unzip(build(value));
    expect(files).toHaveProperty([Object.keys(files).find((path) => path.endsWith('con-dictionary.aff'))!], value.compiled.aff);
    expect(Object.keys(files).filter((path) => isDeviceName(path.split('/').at(-1)!))).toEqual([]);
    // Every place that names the dictionary has to follow.
    const mentions = Object.values(files).join('\n').match(/\bcon[\w-]*\.(?:aff|dic)\b/g) ?? [];
    expect(mentions.filter((name) => !name.startsWith('con-dictionary.'))).toEqual([]);
  });

  it('does not claim a licence that nobody chose', () => {
    const value = input(fixtures.cy);
    value.project.info.licence = ' ';
    const files = unzip(toHunspellZip(value));
    expect(files['LICENSE.txt']).toContain('The makers have not chosen a licence yet.');
    expect(files['README.txt']).toContain('Ask them before you pass this on.');
  });

  it('carries the full text of the MIT licence with owners and year', () => {
    const value = input(fixtures.cy);
    Object.assign(value.project.info, { licence: 'MIT', authors: ['Non', 'Siân'] });
    expect(unzip(toHunspellZip(value))['LICENSE.txt']).toContain('Copyright (c) 2026 Non, Siân\n\nPermission is hereby granted, free of charge');
  });
});

describe('toOxt', () => {
  it('announces the dictionary without touching a language that LibreOffice has', () => {
    const files = unzip(toOxt(input(fixtures.cy)));
    expect(Object.keys(files).filter((path) => path.endsWith('.xcu'))).toEqual(['dictionaries.xcu']);
    expect(files['dictionaries.xcu']).toContain('<value>cy cy-GB</value>');
    expect(files['dictionaries.xcu']).toContain('<value>%origin%/dictionaries/cy.aff %origin%/dictionaries/cy.dic</value>');
    expect(files['description.xml']).toContain('<identifier value="spellseed.dictionary.cy"/>');
    expect(files['description.xml']).toContain('OpenOffice.org-minimal-version');
  });

  it('adds a language that LibreOffice does not have to the right menu', () => {
    const files = unzip(toOxt(input(fixtures.azeri)));
    expect(files['languages.xcu']).toContain('<node oor:name="az-Arab-IR" oor:op="fuse">');
    expect(files['languages.xcu']).toContain('<value>تۆرکجه (South Azerbaijani)</value>');
    expect(files['languages.xcu']).toMatch(/ScriptType" oor:type="xs:int"><value>4</);
    expect(files['META-INF/manifest.xml']).toContain('manifest:full-path="languages.xcu"');
    expect(files['description.xml']).toContain('<lo:LibreOffice-minimal-version value="5.3"');
    expect(files['README.txt']).toContain('switch on "Complex text layout"');
    expect(files['README.txt']).toContain('look for the language under "Complex", and choose تۆرکجه (South Azerbaijani).');
  });

  it('escapes what people typed, and drops what XML cannot hold', () => {
    const value = input(fixtures.lad, { report: null });
    Object.assign(value.project.info, { title: 'A & B <i>"\u0001\ud800x', authors: ['<x>'], homepage: 'https://example.org/?a=1&b="2"' });
    value.project.language = { ...value.project.language, name: ']]><evil>' };
    const files = unzip(toOxt(value));
    expect(files['description.xml']).toContain('<name lang="en">A &#38; B &#60;i&#62;&#34; x (draft)</name>');
    expect(files['description.xml']).toContain('xlink:href="https://example.org/?a=1&#38;b=&#34;2&#34;" lang="en">&#60;x&#62;</name>');
    expect(files['languages.xcu']).toContain('<value>]]&#62;&#60;evil&#62; (Ladino)</value>');
    value.project.info.homepage = 'javascript:alert(1)';
    expect(unzip(toOxt(value))['description.xml']).not.toContain('javascript');
  });

  it('makes a version number out of whatever was typed', () => {
    const version = (typed: string): string => {
      const value = input(fixtures.cy);
      value.project.info.version = typed;
      return /<version value="([^"]*)"/.exec(unzip(toOxt(value))['description.xml']!)![1]!;
    };
    expect(['2', '1.02.3', 'v1.4-beta', '2026.03.01.1.9', 'first', '1.0.0'].map(version)).toEqual(['2', '1.2.3', '1.4', '2026.3.1.1', '0.1', '1.0.0']);
  });
});

describe('toXpi', () => {
  it('is a dictionary add-on that collects nothing', () => {
    expect(manifest(input(fixtures.sme), { geckoId: 'giella@example.org' })).toEqual({
      manifest_version: 2,
      name: 'Northern Sami words',
      version: '1.2.0',
      description: 'Spell checking for Davvisámegiella (Northern Sami).',
      author: 'Test Author',
      browser_specific_settings: { gecko: { id: 'giella@example.org', strict_min_version: '61.0', data_collection_permissions: { required: ['none'] } } },
      dictionaries: { sme: 'dictionaries/sme.dic' },
    });
  });

  it('keeps the limits of the add-on store without cutting a character in two', () => {
    const value = input(fixtures.cy, { report: null });
    value.project.info.title = '𞤀'.repeat(60);
    value.project.info.description = '𞤀'.repeat(300);
    const { name, description } = manifest(value) as { name: string; description: string };
    expect(name).toBe(`${'𞤀'.repeat(18)}… (draft)`);
    expect(name).toHaveLength(45);
    expect(description).toBe(`${'𞤀'.repeat(124)}…`);
  });

  it('has an id of its own for every language, and refuses ids that Firefox refuses', () => {
    expect(defaultGeckoId(input(fixtures.azeri).project)).toBe('az-arab@dictionaries.spellseed');
    for (const geckoId of ['no spaces@x', 'name', 'a@b@c', '{123}', '', `${'x'.repeat(80)}@y`]) {
      expect(() => toXpi(input(fixtures.cy), { geckoId })).toThrow('cannot be the id of a Firefox add-on');
    }
    expect(manifest(input(fixtures.cy), { geckoId: '{01234567-89ab-cdef-0123-456789abcdef}' }).browser_specific_settings.gecko.id).toMatch(/^\{/);
  });

  it('takes the id from the project, and says which ones Firefox takes', () => {
    const value = input(fixtures.cy);
    value.project.info.addonId = 'geiriau@example.org';
    expect(manifest(value).browser_specific_settings.gecko.id).toBe('geiriau@example.org');
    expect(manifest(value, { geckoId: 'arall@example.org' }).browser_specific_settings.gecko.id).toBe('arall@example.org');
    expect(['geiriau@example.org', '@example', 'geiriau', 'a b@c', 'yorùbá@example.org', ''].map(isGeckoId)).toEqual([true, true, false, false, false, false]);
  });

  it('says that Mozilla has to sign it', () => {
    expect(unzip(toXpi(input(fixtures.cy)))['README.txt']).toContain('Firefox only installs add-ons that Mozilla has signed.');
  });
});

describe('lists', () => {
  const value = input({
    language: { ...fixtures.cy.language, edgeChars: '-' },
    words: { llyfr: ['au'], Cymru: [], "a'i": [], '-lar': [], '=1+1': [], '@home': [], '#x': [], 'a\u2028b': [] },
  });
  value.project.sources = [source({ text: 'Llyfr a llyfr. Yng Nghymru, Cymru a CYMRU! llyfr', words: 9 })];

  it('writes one word per line, sorted, with nothing that a spreadsheet would run', () => {
    const file = toWordList(value);
    expect(file.name).toBe('cy-words-1.2.0.txt');
    expect(text(file.bytes)).toBe("-lar\nCymru\na'i\nllyfr\nllyfrau\n");
  });

  it('tells Keyman how often each word was seen, and keeps quiet about words it never saw', () => {
    const file = toKeymanTsv({ ...value, report: null });
    expect(file.name).toBe('cy-keyman-1.2.0-draft.tsv');
    const lines = text(file.bytes).split('\n');
    expect(lines.filter((line) => line !== '' && !line.startsWith('#'))).toEqual(['Cymru\t2', "a'i\t", 'llyfr\t3', 'llyfrau\t']);
    expect(lines.filter((line) => line.startsWith('#')).join('\n')).toBe(
      '# Welsh words 1.2.0, 2026-03-01\n# Language: Cymraeg (Welsh), cy\n# DRAFT. This dictionary is not finished. It will underline many words that are written correctly.\n' +
      '# Licence: Creative Commons Attribution 4.0\n# Add this file to a lexical model project in Keyman Developer.',
    );
  });

  it('lets no line break or control character out of the project into a file', () => {
    const hostile = input({ ...fixtures.cy, words: { llyfr: [], '"x': [] } });
    hostile.project.info = {
      ...hostile.project.info, licence: 'Free\n=HYPERLINK("http://example.org")\u001b[2J', description: 'One\u0007 line.\r\nAnother\u009b2J line.',
      title: 'A\n=1', version: '1.0\n=2',
    };
    const lines = text(toKeymanTsv(hostile).bytes).split('\n').filter(Boolean);
    expect(lines.filter((line) => !line.startsWith('#'))).toEqual(['llyfr\t']);
    expect(lines).toContain('# Licence: Free =HYPERLINK("http://example.org") [2J');
    for (const [name, content] of Object.entries(unzip(toHunspellZip(hostile)))) {
      expect(content, name).not.toMatch(/(?![\n\t])\p{Cc}/u);
      if (name.endsWith('README.txt')) expect(content).toContain('One line.\nAnother2J line.');
    }
  });

  it('gives the report card as it was measured', () => {
    expect(JSON.parse(text(toReportJson(value).bytes))).toEqual(usable);
    for (const report of [null, { ...usable, grade: 'not-enough-text' as const }]) {
      expect(() => toReportJson({ ...value, report })).toThrow('has not been measured');
    }
  });
});

describe('allPackages', () => {
  it('makes everything, each with a name of its own', () => {
    expect(allPackages(input(fixtures.talori)).map(({ name }) => name)).toEqual([
      'qaa-x-talori-spelling-1.2.0.oxt', 'qaa-x-talori-spelling-1.2.0.xpi', 'qaa-x-talori-checker-1.2.0.html', 'qaa-x-talori-hunspell-1.2.0.zip',
      'qaa-x-talori-words-1.2.0.txt', 'qaa-x-talori-keyman-1.2.0.tsv', 'qaa-x-talori-report-1.2.0.json',
    ]);
  });

  it('leaves out what there is nothing for', () => {
    const value = input(fixtures.talori, { report: null });
    value.compiled.stats.accepts = MAX_LISTED + 1;
    expect(allPackages(value).map(({ name }) => name.split('.').at(-1))).toEqual(['oxt', 'xpi', 'html', 'zip']);
  });

  it('never lets a language tag choose a path', () => {
    const value = input(fixtures.cy);
    value.project.language = { ...value.project.language, tag: '../../etc/cy "<x>' };
    // Such a tag is refused when a project is opened; the names must not depend on that.
    expect(toHunspellZip(value).name).toBe('etccyx-hunspell-1.2.0.zip');
    expect(Object.keys(unzip(toHunspellZip(value)))).toContain('etccyx.aff');
  });
});
