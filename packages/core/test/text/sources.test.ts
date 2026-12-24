import { describe, expect, test } from 'vitest';
import type { CleanSettings, LanguageSettings, SourceNote } from '../../src/types.ts';
import { buildLexicon, checkSources, defaultLanguage, newSource, normalizeText, sha256 } from '../../src/text/index.ts';
import { PROFILES } from '../../src/data/profiles.ts';
import { PROFILE_SIZE } from '../../src/text/trigrams.ts';
import { plainCleaning, projectOf } from './helpers.ts';
import { foreign, kabardian, ladino, northernSami } from './passages.ts';

function check(texts: string[], tag = 'se', options: { language?: Partial<LanguageSettings>; clean?: Partial<CleanSettings> } = {}) {
  const project = projectOf(texts, { language: { ...defaultLanguage(tag), ...options.language }, clean: options.clean ?? {} });
  return checkSources(project, buildLexicon(project));
}
const only = (notes: SourceNote[], kind: SourceNote['kind']) => notes.filter((note) => note.kind === kind);

describe('newSource', () => {
  const en = defaultLanguage('en');

  test('counts words and names the text by its content', () => {
    const source = newSource({ title: 'Tales', author: 'A. B.', text: '\ufeffOne\r\ntwo, three' }, en);
    const text = 'One\ntwo, three';
    expect(source).toEqual({
      id: sha256(text).slice(0, 12), title: 'Tales', author: 'A. B.', text, shareText: true, sha256: sha256(text), words: 3,
    });
    expect(newSource({ title: 'Again', text, shareText: false }, en)).toMatchObject({ id: source.id, shareText: false });
  });

  test('broken surrogates cannot make the saved file differ from the text', () => {
    expect(newSource({ title: '', text: 'a\ud800b 😀' }, en).text).toBe('a\ufffdb 😀');
  });
});

describe('foreign passages', () => {
  test.each(Object.entries(foreign))('%s inside a Northern Sami text', (tag, passage) => {
    const text = [...northernSami.slice(0, 4), passage, ...northernSami.slice(4)].join('\n');
    expect(only(check([text]), 'foreign')).toEqual([
      { kind: 'foreign', source: 's0', lines: ['s0:5'], examples: [expect.any(String)], looksLike: tag, count: 1 },
    ]);
  });

  test('Russian inside Kabardian', () => {
    expect(only(check([[foreign.ru, ...kabardian].join('\n')], 'kbd'), 'foreign')).toMatchObject([
      { lines: ['s0:1'], looksLike: 'ru' },
    ]);
  });

  test.each([['se', northernSami], ['lad', ladino], ['kbd', kabardian]])('nothing to report in plain %s', (tag, text) => {
    expect(check([text.join('\n')], tag)).toEqual([]);
  });

  // One line of the project's own language among Northern Sami: if its profile were not left out, the
  // line would be reported, as the same line is in a project that has another tag.
  test.each([['en', 'en', 'en'], ['nb', 'nb', 'nb'], ['no', 'nb', 'nb']] as const)(
    "a project tagged %s is not told that its own language is foreign",
    (tag, passage, name) => {
      const text = [...northernSami, foreign[passage]].join('\n');
      expect(only(check([text], tag), 'foreign').map((note) => note.looksLike)).not.toContain(name);
      expect(only(check([text], 'se'), 'foreign').map((note) => note.looksLike)).toContain(name);
    },
  );

  test('profiles carry canonical tags, or a project would not recognise its own', () => {
    expect(Object.keys(PROFILES).map((tag) => defaultLanguage(tag).tag)).toEqual(Object.keys(PROFILES));
  });

  test('short lines are judged together, up to the next empty line', () => {
    const song = 'The boat goes out\nat break of day\nand all the children\nwave and say';
    const text = [...northernSami, '', song, '', 'OK then'].join('\n');
    expect(only(check([text]), 'foreign')).toMatchObject([
      { lines: ['s0:9', 's0:10', 's0:11'], looksLike: 'en', count: 3 },
    ]);
  });

  test('says nothing when most of the text seems foreign: nobody can tell which part is the language', () => {
    const { en, es, fr, fi, nb, tr } = foreign;
    const guests = [en, es, fr, fi, nb, tr];
    expect(only(check([[...northernSami, ...guests.slice(0, 4)].join('\n')]), 'foreign').map((note) => note.looksLike)).toEqual(
      ['en', 'es', 'fr', 'fi'],
    );
    expect(only(check([[...northernSami.slice(0, 4), ...guests].join('\n')]), 'foreign')).toEqual([]);
  });

  test('less than 40 letters say nothing', () => {
    expect(check([[...northernSami, 'The boat goes out at break of day'].join('\n')])).toEqual([]);
  });

  test('lines that were left out are not reported again, and the keys fit the cleaning settings', () => {
    const texts = [northernSami.join('\r\n'), [northernSami[0], foreign.en, northernSami[1]].join('\n')];
    const [note] = only(check(texts), 'foreign');
    expect(note).toMatchObject({ source: 's1', lines: ['s1:2'] });
    const clean = { ...plainCleaning, excludedLines: note!.lines };
    expect(normalizeText(texts[1]!, defaultLanguage('se'), clean, 's1')).toBe(`${northernSami[0]}\n\n${northernSami[1]}`);
    expect(only(check(texts, 'se', { clean }), 'foreign')).toEqual([]);
  });

  test('the bundled profiles are whole: 43 languages, 300 different trigrams each', () => {
    expect(Object.keys(PROFILES)).toHaveLength(43);
    for (const profile of Object.values(PROFILES)) {
      const chars = [...profile];
      const trigrams = new Set(Array.from({ length: chars.length / 3 }, (_, i) => chars.slice(i * 3, i * 3 + 3).join('')));
      expect(trigrams.size).toBe(PROFILE_SIZE);
    }
  });
});

describe('other notes', () => {
  test('repeated lines: all copies but the first', () => {
    const page = (n: number) => `Min gilli girji ${n}\n${northernSami[n]}`;
    const notes = check([[page(1), page(2)].join('\n'), page(3)]);
    expect(only(notes, 'repeated-lines')).toEqual([
      { kind: 'repeated-lines', source: 's0', lines: ['s0:3'], examples: ['Min gilli girji 2'], count: 1 },
      { kind: 'repeated-lines', source: 's1', lines: ['s1:1'], examples: ['Min gilli girji 3'], count: 1 },
    ]);
  });

  test('mixed apostrophes: the words typed in the less usual way', () => {
    const notes = check([`${northernSami.join('\n')} a'b a'b c'd`, `${northernSami[0]} ${northernSami[2]} a’b a’b x’y`]);
    expect(only(notes, 'mixed-apostrophes')).toEqual([
      { kind: 'mixed-apostrophes', source: 's1', lines: [], examples: ['a’b', 'x’y'], count: 3 },
    ]);
  });

  test('letters that a language lists beside its apostrophe are not a mixture', () => {
    const text = `${northernSami.join('\n')} oʻz aʼlo o'q`;
    expect(only(check([text], 'uz', { language: { wordChars: "'-ʻʼ" } }), 'mixed-apostrophes')).toEqual([]);
    expect(only(check([text], 'uz'), 'mixed-apostrophes')).toHaveLength(1);
  });

  test('words of two scripts', () => {
    const notes = check([`${kabardian.join('\n')} хaбзэ хaбзэ къэрaл`], 'kbd');
    expect(only(notes, 'mixed-scripts')).toEqual([
      { kind: 'mixed-scripts', source: 's0', lines: [], examples: ['хaбзэ', 'къэрaл'], count: 3 },
    ]);
  });

  test('mostly symbols', () => {
    const table = '12 | 45 | 77 | 34,5 %\n1 = 2 + 3 (4)\nSubmi 2020\n99 / 100 : 3 * 4 - 7';
    const notes = check([northernSami.join('\n'), table]);
    expect(only(notes, 'mostly-symbols')).toMatchObject([{ source: 's1', lines: ['s1:1', 's1:2', 's1:4'], count: 3 }]);
    expect(only(notes, 'short')).toEqual([{ kind: 'short', source: 's1', lines: [], examples: [expect.stringMatching(/^12 \|/)], count: 1 }]);
  });

  test('a source without its text is passed over', () => {
    const project = projectOf([undefined]);
    expect(checkSources(project, buildLexicon(project))).toEqual([]);
  });

  test('a source in another spelling than the rest', () => {
    const copies = (text: string[], n: number) =>
      Array.from({ length: n }, (_, i) => [...text.slice(i % text.length), ...text.slice(0, i % text.length)].join(' ')).join('\n');
    const three = (text: string[]) => copies(text, 3);
    // Kabardian needs more copies to reach the 1,500 letters below which sources are not compared.
    const notes = check([three(northernSami), three([...northernSami].reverse()), copies(kabardian, 6)]);
    expect(only(notes, 'unlike-others')).toMatchObject([{ source: 's2', lines: [] }]);
    // Two sources: the smaller one is the odd one.
    expect(only(check([three(ladino), three(northernSami).slice(0, 2500)]), 'unlike-others')).toMatchObject([{ source: 's1' }]);
    expect(only(check([three(ladino), three([...ladino].reverse())]), 'unlike-others')).toEqual([]);
  });
});
