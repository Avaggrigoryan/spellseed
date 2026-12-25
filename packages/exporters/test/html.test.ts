import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { inflateSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
// @ts-expect-error A plain script without types.
import { generate, target } from '../../../scripts/gen-html-runtime.mjs';
import { reportInWords } from '../src/common.ts';
import { toHtmlChecker, type HtmlCheckerOptions, type PackageInput } from '../src/index.ts';
import { fixtures, input, usable } from './fixtures.ts';

const page = (value: PackageInput, options?: HtmlCheckerOptions): string => new TextDecoder().decode(toHtmlChecker(value, options).bytes);
const element = (html: string, id: string): string => new RegExp(` id="${id}"[^>]*>([^<]*)<`).exec(html)![1]!;

describe('the script inside the page', () => {
  it('is what the sources say today (otherwise run: node scripts/gen-html-runtime.mjs)', async () => {
    expect((await generate()) === (await readFile(target, 'utf8'))).toBe(true);
  });
});

describe('toHtmlChecker', () => {
  it('holds everything in one small file', () => {
    const { name, mime, bytes } = toHtmlChecker(input(fixtures.cy));
    expect([name, mime]).toEqual(['cy-checker-1.2.0.html', 'text/html;charset=utf-8']);
    expect(bytes.length).toBeLessThan(100_000);
    const html = new TextDecoder().decode(bytes);
    // The only addresses are links that a person may follow.
    expect(html.replace(/<a href="[^"]*"/g, '').match(/\s(?:src|href|action)=/g)).toBeNull();
    expect(html).not.toMatch(/@import|<link/);
  });

  it('gives the same bytes for the same input', () => {
    expect(toHtmlChecker(input(fixtures.azeri)).bytes).toEqual(toHtmlChecker(input(fixtures.azeri)).bytes);
  });

  it('does not depend on the order in which the settings of the language are kept', () => {
    const value = input(fixtures.cy);
    const language = Object.fromEntries(Object.entries(value.project.language).reverse()) as typeof value.project.language;
    expect(toHtmlChecker({ ...value, project: { ...value.project, language } }).bytes).toEqual(toHtmlChecker(value).bytes);
  });

  it('allows its own script and styles and nothing else', () => {
    const html = page(input(fixtures.cy));
    const hash = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    const policy = /Content-Security-Policy" content="([^"]*)"/.exec(html)![1]!;
    expect(policy.split('; ')).toEqual([
      "default-src 'none'", `script-src ${hash(script)}`, `style-src ${hash(style)}`, 'img-src data:', "base-uri 'none'", "form-action 'none'",
    ]);
  });

  it('carries the dictionary letter by letter', () => {
    const value = input(fixtures.adlam);
    const packed = Buffer.from(element(page(value), 'words'), 'base64');
    expect(strFromU8(inflateSync(packed)).split('\0')).toEqual([value.compiled.aff, value.compiled.dic]);
  });

  it('says it is a draft exactly when it is one', () => {
    const band = '<strong>Draft</strong> This dictionary is not finished.';
    expect(page(input(fixtures.cy))).not.toContain('Draft</strong>');
    expect(page(input(fixtures.cy, { report: { ...usable, grade: 'draft' } }))).toContain(band);
    const unmeasured = page(input(fixtures.cy, { report: null }));
    expect(unmeasured).toContain(band);
    expect(unmeasured).toContain('<title>Cymraeg (Welsh) (Draft)</title>');
    expect(unmeasured).toContain('There was not enough text to measure');
    expect(toHtmlChecker(input(fixtures.cy, { report: null })).name).toBe('cy-checker-1.2.0-draft.html');
  });

  it('gives the measured numbers and never rounds up to all', () => {
    const html = page(input(fixtures.cy, { report: { ...usable, running: { value: 0.998, low: 0.99, high: 1 } } }));
    expect(html).toContain('<li>Words it knows in text it has never seen: about 99 of 100</li>');
    expect(html).toContain('<li>Correct words it underlines on a page of 250 words: about 15</li>');
    expect(html).toContain('<li>Measured on this many words of text: 41,200</li>');
  });

  it('has no share of mistakes when there was no word to try one in', () => {
    const report = { ...usable, grade: 'draft' as const, typosCaught: 0 };
    expect(page(input(fixtures.cy, { report }))).not.toContain('<li>One-letter typing mistakes it notices');
    expect(page(input(fixtures.cy))).toContain('<li>One-letter typing mistakes it notices: about 93 of 100');
    expect(reportInWords(report).join(' ')).toContain('It cannot be said yet how many typing mistakes it notices');
    expect(reportInWords(report).join(' ')).not.toContain(' 0 of 100');
  });

  it('names the makers, the licence and the sources', () => {
    const value = input(fixtures.cy);
    value.project.info.authors = ['Non Llwyd', 'Papur Bro'];
    value.project.sources = [{ id: 'a', title: 'Papur Bro 2019', author: 'Golygyddion', licence: 'CC-BY-4.0', permission: 'Ask before you use it for advertising', shareText: true, sha256: '', words: 3 }];
    const html = page(value);
    expect(html).toContain('<dt>Made by</dt><dd><bdi>Non Llwyd</bdi>, <bdi>Papur Bro</bdi></dd>');
    expect(html).toContain('<a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">Creative Commons Attribution 4.0</a>');
    expect(html).toContain('<li><bdi>Papur Bro 2019</bdi> <span class="quiet"><bdi>Golygyddion</bdi>, <bdi>CC-BY-4.0</bdi>, <bdi>Ask before you use it for advertising</bdi></span></li>');
    value.project.info.licence = '';
    expect(page(value)).toContain('<dt>Licence</dt><dd>The makers have not chosen a licence yet.');
  });

  it('speaks the language of the project when it is given the words', () => {
    const strings = { copy: 'Copïo’r testun', unlisted: 'Geiriau nad ydynt yn y rhestr: {count}' };
    const html = page(input(fixtures.cy), { strings });
    expect(html).toContain('<html lang="cy" dir="ltr">');
    expect(html).toContain('id="copy">Copïo’r testun</button>');
    // What has no translation yet stays English.
    expect(html).toContain('id="print">Print</button>');
    expect(page(input(fixtures.cy))).toContain('<html lang="en" dir="ltr">');
    expect(page(input(fixtures.azeri), { strings })).toContain('<html lang="az-Arab" dir="rtl">');
    expect(page(input(fixtures.azeri), { strings, stringsLanguage: { tag: 'fr', direction: 'ltr' } })).toContain('<html lang="fr" dir="ltr">');
  });

  it('turns everything people typed into plain text', () => {
    const evil = '</script></style><img src=x onerror="document.title=\'taken over\'">&amp;\'"';
    const value = input({
      language: { ...fixtures.cy.language, name: evil, englishName: evil, wordChars: `'-${evil}` },
      words: { '</script><img/src=x/onerror=alert(1)>': [] },
    });
    Object.assign(value.project.info, { title: evil, description: evil, authors: [evil], licence: evil, version: evil, homepage: 'javascript:alert(1)' });
    value.project.sources = [{ id: 'a', title: evil, author: evil, licence: evil, permission: evil, shareText: true, sha256: '', words: 3 }];
    const html = page({ ...value, date: evil }, { strings: { copy: evil, similar: evil }, stringsLanguage: { tag: evil.slice(0, 0) || 'en', direction: 'ltr' } });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:alert(1)"');
    expect(html.match(/<script/g)).toHaveLength(4);
    expect(html.match(/<\/script/g)).toHaveLength(4);
    expect(html.match(/<\/style/g)).toHaveLength(1);
    expect(html).toContain('&#60;/script&#62;&#60;/style&#62;&#60;img src=x onerror=&#34;');
    expect(JSON.parse(element(html, 'setup')).language.name).toBe(evil);
  });
});
