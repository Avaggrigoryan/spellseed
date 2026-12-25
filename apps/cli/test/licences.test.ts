import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allBunLicences, linkedNames, namesWithText, writeTexts } from '../build/bun-licences.ts';
// @ts-expect-error A plain script without types.
import { thirdPartyLicences } from '../build/parts.mjs';

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const version = read('.bun-version').trim();
const list = read(`apps/cli/build/bun-licences/bun-${version}.md`);
const texts = read(`apps/cli/build/bun-licences/bun-${version}-texts.txt`);

describe('the licences that go along with the programs', () => {
  it('has the text for every part of the Bun we build with', () => {
    const all = allBunLicences(list, texts);
    expect(linkedNames(list).length).toBeGreaterThan(120);
    for (const phrase of [
      'GNU LIBRARY GENERAL PUBLIC LICENSE', 'GNU LESSER GENERAL PUBLIC LICENSE', 'Copyright (C) 2019, Cloudflare, Inc.', 'Copyright (c) 2010, Google Inc.',
      'Tim Kientzle', 'Eric Biggers', 'Brotli Authors', 'Randy', 'Nick Galbreath', 'Daan Leijen', 'Massachusetts Institute of Technology', 'libuv project contributors',
    ]) expect(all).toContain(phrase);
  });

  it('stops when a part has none', () => {
    const more = `${list}\n| [\`newlib\`](https://github.com/new/newlib) | MIT |\n`;
    expect(() => allBunLicences(more, texts)).toThrow('no licence text: newlib.');
    expect(() => allBunLicences(list, writeTexts([{ name: 'Bun', text: 'x' }]))).toThrow('JavaScriptCore');
  });

  it('writes a text that several share only once', () => {
    const both = writeTexts([{ name: 'a', text: 'Free\r\nfor all ' }, { name: 'b', text: 'Free\nfor all' }, { name: 'c', text: 'Mine' }]);
    expect(both.match(/Free/g)).toHaveLength(1);
    expect([...namesWithText(both)]).toEqual(['a', 'b', 'c']);
  });

  it('names what the app itself uses', () => {
    const all = thirdPartyLicences();
    for (const phrase of ['UNICODE LICENSE V3', 'SIL OPEN FONT LICENSE', 'MOZILLA PUBLIC LICENSE', 'preact']) expect(all).toContain(phrase);
  });
});
