/**
 * Writes the two data files the web app ships with. Run by hand when the sources change:
 *
 *   node apps/web/scripts/build-data.mjs
 *
 * src/data/udhr.json       Article 1 of the Universal Declaration of Human Rights in a few languages,
 *                          for the front page.
 * src/data/languages.json  Names to search when somebody starts a project. Browsers only carry names for
 *                          about 350 languages, and the ones this tool is for are mostly not among them.
 *                          The list joins the names in Node's full copy of the Unicode CLDR with those of
 *                          the languages the Declaration has been translated into.
 */
import { writeFile } from 'node:fs/promises';

const BASE = 'https://raw.githubusercontent.com/unicode-org/udhr/main/data/udhr/';
const OUT = new URL('../src/data/', import.meta.url);

/**
 * File in the archive, tag, what the speakers call the language, English name.
 * Checked by eye before adding: the archive's Chuvash file, for example, holds another declaration,
 * its Guaraní Article 1 has a typing error, and its first Māori version leaves out the long vowels.
 */
const SAMPLES = [
  ['yor', 'yo', 'Yorùbá', 'Yoruba'],
  ['quz', 'quz', 'Runasimi', 'Cusco Quechua'],
  ['sme', 'se', 'Davvisámegiella', 'North Sámi'],
  ['tir', 'ti', 'ትግርኛ', 'Tigrinya'],
  ['uig_arab', 'ug', 'ئۇيغۇرچە', 'Uyghur'],
  ['wol', 'wo', 'Wolof', 'Wolof'],
  ['069', 'mi', 'Te reo Māori', 'Māori'],
  ['chr_uppercase', 'chr', 'ᏣᎳᎩ', 'Cherokee'],
  ['sah', 'sah', 'Саха тыла', 'Sakha'],
  ['lad', 'lad-Latn', 'Ladino', 'Ladino'],
  ['zgh', 'zgh', 'ⵜⴰⵎⴰⵣⵉⵖⵜ', 'Tamazight'],
];

const fetchText = async (name) => {
  const response = await fetch(BASE + name);
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response.text();
};

const decodeEntities = (text) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const attributes = (tag) =>
  Object.fromEntries([...tag.matchAll(/([\w:-]+)=(['"])(.*?)\2/g)].map((m) => [m[1], decodeEntities(m[3])]));

/** Lines of compact JSON, so that a changed entry is a changed line. */
const listOf = (items) => `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`;

async function buildUdhr() {
  const texts = await Promise.all(
    SAMPLES.map(async ([file, tag, name, englishName]) => {
      const xml = await fetchText(`udhr_${file}.xml`);
      const article = /<article number=['"]1['"][^>]*>([\s\S]*?)<\/article>/.exec(xml)?.[1] ?? '';
      const text = [...article.matchAll(/<para>([\s\S]*?)<\/para>/g)]
        .map((m) => decodeEntities(m[1]).replace(/\s+/g, ' ').trim())
        .join(' ')
        .normalize('NFC');
      if (!text) throw new Error(`${file}: no Article 1`);
      return { tag, name, englishName, direction: attributes(/<udhr[^>]*>/.exec(xml)[0]).dir, text };
    }),
  );
  const credit =
    'Universal Declaration of Human Rights, Article 1. Translations: Office of the United Nations High Commissioner for Human Rights. Digital texts: UDHR in Unicode, https://github.com/unicode-org/udhr';
  await writeFile(
    new URL('udhr.json', OUT),
    `{\n  "credit": ${JSON.stringify(credit)},\n  "texts": ${listOf(texts)}\n}\n`,
  );
  return texts.length;
}

/** "Quechua, Cusco" → "Cusco Quechua"; notes in brackets go. */
const plainName = (name) => {
  const [first, ...rest] = name
    .replace(/\([^)]*\)/g, '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return [...rest, first].filter(Boolean).join(' ');
};

async function buildLanguages() {
  const english = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
  const names = new Map();
  const nameOf = (display, tag) => {
    try {
      return display.of(tag);
    } catch {
      return undefined;
    }
  };

  const letters = 'abcdefghijklmnopqrstuvwxyz';
  for (const a of letters)
    for (const b of letters)
      for (const c of ['', ...letters]) {
        const tag = Intl.getCanonicalLocales(a + b + c)[0];
        const name = nameOf(english, tag);
        if (!name || names.has(tag) || /^(und|mul|zxx|mis)$/.test(tag)) continue;
        const own = new Intl.DisplayNames([tag], { type: 'language', fallback: 'none' });
        const known = own.resolvedOptions().locale.split('-')[0] === tag;
        names.set(tag, { name, own: (known && nameOf(own, tag)) || '' });
      }

  const index = await fetchText('index.xml');
  for (const [entry] of index.matchAll(/<udhr [^>]*>/g)) {
    const { bcp47, n } = attributes(entry);
    const name = plainName(n ?? '');
    if (!name || !/^[a-z]{2,3}\b/.test(bcp47 ?? '') || /^(und|mul|zxx|mis)\b/.test(bcp47)) continue;
    // As it is there: Intl would turn Cusco Quechua, "quz", into Quechua, "qu".
    const tag = bcp47.split('-')[0].toLowerCase();
    // "hau" is only the longer code for "ha".
    if (names.has(tag) || names.get(Intl.getCanonicalLocales(tag)[0])?.name === name) continue;
    names.set(tag, { name, own: '' });
  }
  for (const [, tag, own, englishName] of SAMPLES) {
    const language = tag.split('-')[0];
    const entry = names.get(language) ?? { name: englishName, own: '' };
    names.set(language, { ...entry, own: entry.own || own });
  }

  const rows = [...names]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([tag, { name, own }]) => (own && own !== name ? [tag, name.normalize('NFC'), own.normalize('NFC')] : [tag, name.normalize('NFC')]));
  const credit =
    'Language names: Unicode CLDR (Unicode License v3) and the index of UDHR in Unicode, https://github.com/unicode-org/udhr';
  await writeFile(
    new URL('languages.json', OUT),
    `{\n  "credit": ${JSON.stringify(credit)},\n  "names": ${listOf(rows)}\n}\n`,
  );
  return rows.length;
}

const [texts, languages] = await Promise.all([buildUdhr(), buildLanguages()]);
console.log(`udhr.json: ${texts} texts, languages.json: ${languages} languages`);
