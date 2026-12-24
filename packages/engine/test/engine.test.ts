import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as EngineModule from '../src/index.ts';

const wasmPath = createRequire(import.meta.url).resolve('hunspell-wasm/wasm/hunspell.wasm');

const AFF = "SET UTF-8\nTRY esianrtolcdugmphbyfvkwz'\nNOSUGGEST !\nSFX S Y 1\nSFX S 0 s .\nPFX U Y 1\nPFX U 0 un .\n";
const DIC = '5\nword/S\ndo/U\nÉcole\nὀψάριον\ndamn/!\n';

let createEngine: typeof EngineModule.createEngine;
let engineLicenceNotice: string;

// Every test gets a module of its own, because the WebAssembly instance is shared by everything in one module.
beforeEach(async () => {
  vi.resetModules();
  ({ createEngine, engineLicenceNotice } = await import('../src/index.ts'));
});
afterEach(() => vi.restoreAllMocks());

describe('createEngine', () => {
  it('checks and suggests', async () => {
    const engine = await createEngine(AFF, DIC);
    expect(['word', 'words', 'Words', 'undo', 'école', 'École', 'ὀψάριον', 'wrod', 'unword', '12'].map((word) => engine.check(word)))
      .toEqual([true, true, true, true, false, true, true, false, false, true]);
    expect(engine.suggest('wrod')).toEqual(['word']);
    expect(engine.suggest('Écoel')).toEqual(['École']);
    expect(engine.suggest('damm')).toEqual([]);
    engine.dispose();
  });

  it('limits the number of suggestions, to eight by default', async () => {
    const words = [...'abcdefghijklmnop'].map((letter) => `wor${letter}`);
    const engine = await createEngine('SET UTF-8\nTRY abcdefghijklmnop\nMAXDIFF 10\n', `${words.length}\n${words.join('\n')}\n`);
    expect(engine.suggest('worz', 3)).toHaveLength(3);
    expect(engine.suggest('worz').length).toBeLessThanOrEqual(8);
    expect(engine.suggest('worz', 0)).toEqual([]);
    engine.dispose();
  });

  it.each([
    ['the bytes of the module', () => ({ wasmBinary: new Uint8Array(readFileSync(wasmPath)) })],
    ['an ArrayBuffer', () => ({ wasmBinary: new Uint8Array(readFileSync(wasmPath)).buffer })],
  ])('starts from %s without looking for a file', async (_, options) => {
    const engine = await createEngine(AFF, DIC, options());
    expect(engine.check('words')).toBe(true);
    engine.dispose();
  });

  it('starts from an address, and says clearly when nothing is there', async () => {
    const server = createServer((request, response) => {
      if (request.url === '/hunspell.wasm') response.end(readFileSync(wasmPath));
      else response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      await expect(createEngine(AFF, DIC, { wasmUrl: `${base}/gone.wasm` })).rejects.toThrow(/could not be loaded from .*gone\.wasm \(404\)/);
      // A failed start must not stick.
      const engine = await createEngine(AFF, DIC, { wasmUrl: `${base}/hunspell.wasm` });
      expect(engine.check('word')).toBe(true);
      engine.dispose();
    } finally {
      server.close();
    }
  });

  it('says so when the bytes are not WebAssembly, and recovers', async () => {
    await expect(createEngine(AFF, DIC, { wasmBinary: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) })).rejects.toThrow('The Hunspell engine could not start.');
    const engine = await createEngine(AFF, DIC);
    expect(engine.check('word')).toBe(true);
    engine.dispose();
  });

  it('starts WebAssembly once for any number of dictionaries', async () => {
    const instantiate = vi.spyOn(WebAssembly, 'instantiate');
    const engines = await Promise.all(Array.from({ length: 8 }, (_, i) => createEngine('SET UTF-8\n', `1\nword${'x'.repeat(i)}\n`)));
    expect(engines.map((engine) => engine.check('wordxxx'))).toEqual([false, false, false, true, false, false, false, false]);
    expect(instantiate).toHaveBeenCalledTimes(1);
    for (const engine of engines) engine.dispose();
  });
});

describe('dispose', () => {
  it('may be called twice, and leaves other dictionaries alone', async () => {
    const [first, second] = [await createEngine(AFF, DIC), await createEngine(AFF, '1\nother\n')];
    first.dispose();
    first.dispose();
    expect(second.check('other')).toBe(true);
    expect(() => first.check('word')).toThrow('This dictionary has been closed.');
    expect(() => first.suggest('word')).toThrow('This dictionary has been closed.');
    second.dispose();
  });

  /** Tells how much memory the one instance has taken. It can only grow. */
  function memoryMeter(): () => Promise<number> {
    const instantiate = vi.spyOn(WebAssembly, 'instantiate');
    return async () => {
      const { instance } = (await instantiate.mock.results[0]!.value) as WebAssembly.WebAssemblyInstantiatedSource;
      const memory = Object.values(instance.exports).find((value) => value instanceof WebAssembly.Memory);
      return memory!.buffer.byteLength;
    };
  }

  it('gives the memory back', async () => {
    const size = memoryMeter();
    const words = Array.from({ length: 20_000 }, (_, i) => `word${i.toString(36)}`);
    const dic = `${words.length}\n${words.join('\n')}\n`;
    const cycle = async () => {
      const engine = await createEngine(AFF, dic);
      expect(engine.check('word1')).toBe(true);
      expect(engine.suggest('wrod1').length).toBeGreaterThan(0);
      engine.dispose();
    };
    for (let i = 0; i < 3; i++) await cycle();
    const before = await size();
    for (let i = 0; i < 40; i++) await cycle();
    expect(await size()).toBe(before);
  });

  it('is not needed to free the memory of suggestions', async () => {
    const size = memoryMeter();
    // Replacements find long words fast.
    const words = [...'abcdefgh'].map((letter) => 'long'.repeat(22) + letter);
    const engine = await createEngine(['SET UTF-8', 'REP 8', ...words.map((word) => `REP ^xx$ ${word}`), ''].join('\n'), ['8', ...words, ''].join('\n'));
    expect(engine.suggest('xx').sort()).toEqual(words);
    const before = await size();
    for (let i = 0; i < 60_000; i++) engine.suggest('xx');
    expect(await size()).toBe(before);
    engine.dispose();
  });
});

describe('dictionaries', () => {
  it('may be in an old encoding, given as bytes or as text', async () => {
    const latin2 = Uint8Array.from([...'SET ISO8859-2\nTRY \xb3o\n'].map((char) => char.charCodeAt(0)));
    // żółw, łódź
    const words = Uint8Array.from([0x32, 10, 0xbf, 0xf3, 0xb3, 0x77, 10, 0xb3, 0xf3, 0x64, 0xbc, 10]);
    const fromBytes = await createEngine(latin2, words);
    const fromText = await createEngine('SET ISO8859-2\nTRY ło\n', '2\nżółw\nłódź\n');
    for (const engine of [fromBytes, fromText]) {
      expect(['żółw', 'Łódź', 'ŁÓDŹ', 'zolw', 'слово', 'żółw😀'].map((word) => engine.check(word))).toEqual([true, true, true, false, false, false]);
      expect(engine.suggest('żłw')).toContain('żółw');
      expect(engine.suggest('слово')).toEqual([]);
      engine.dispose();
    }
  });

  it.each(['KOI8-R', 'microsoft-cp1251', 'ISO8859-5'])('knows Hunspell\'s name for %s', async (encoding) => {
    const engine = await createEngine(`SET ${encoding}\n`, '1\nслово\n');
    expect([engine.check('слово'), engine.check('Слово'), engine.check('слог')]).toEqual([true, true, false]);
    engine.dispose();
  });

  it('may say their encoding anywhere, with any line ends', async () => {
    for (const aff of ['\ufeffSET UTF-8\r\n', '# note\r\nTRY a\r\nSET UTF-8\r\n', '# note\n\nSET\tUTF-8']) {
      const engine = await createEngine(aff, '1\r\nслово\r\n');
      expect(engine.check('слово')).toBe(true);
      engine.dispose();
    }
  });

  it('without a SET line are read as ISO 8859-1', async () => {
    const engine = await createEngine('TRY é\n', '1\nété\n');
    expect(engine.check('été')).toBe(true);
    engine.dispose();
    await expect(createEngine('TRY a\n', '1\nłódź\n')).rejects.toThrow('The .dic text has letters that ISO8859-1 cannot write. Add the line "SET UTF-8" to the .aff file.');
  });

  it('may be empty or nonsense', async () => {
    for (const [aff, dic] of [['', ''], ['SET UTF-8\n', '0\n'], ['SET UTF-8\n', ''], ['SFX A Y 99\nSFX\n\0\n', 'x\n/\n//\n\0']] as const) {
      const engine = await createEngine(aff, dic);
      expect(engine.check('word')).toBe(false);
      expect(engine.suggest('word')).toEqual([]);
      engine.dispose();
    }
    await expect(createEngine('SET NOSUCH-8\n', '1\na\n')).rejects.toThrow('The dictionary uses the encoding "NOSUCH-8", which is not supported here.');
  });

  it('may hold 200,000 words', async () => {
    const words = Array.from({ length: 200_000 }, (_, i) => `wo${i.toString(36)}`);
    const engine = await createEngine(AFF, `${words.length}\n${words.join('\n')}\n`);
    expect(words.filter((word) => !engine.check(word))).toEqual([]);
    expect(engine.check('wo!')).toBe(false);
    engine.dispose();
  });
});

it('survives any word', async () => {
  const engine = await createEngine(AFF, DIC);
  expect(engine.check('')).toBe(true);
  expect(engine.suggest('')).toEqual([]);
  for (const word of ['a'.repeat(299), 'a'.repeat(300), 'a'.repeat(1023), 'a'.repeat(1024), 'ẹ'.repeat(5_000_000), 'word\0junk', '\0', '\ud800', '-'.repeat(200), 'word-'.repeat(50)]) {
    expect(engine.check(word), JSON.stringify(word.slice(0, 20))).toBe(false);
    expect(Array.isArray(engine.suggest(word))).toBe(true);
  }
  expect(engine.check('word')).toBe(true);
  engine.dispose();
});

it('names the authors, the licence and the place of the source code', () => {
  for (const part of ['Németh László', 'Kevin B. Hendricks', 'Mozilla Public License 1.1', 'https://github.com/hunspell/hunspell', 'https://github.com/rotemdan/hunspell-wasm']) {
    expect(engineLicenceNotice).toContain(part);
  }
});
