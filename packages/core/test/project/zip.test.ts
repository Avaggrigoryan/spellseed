import { spawnSync } from 'node:child_process';
import { crc32 } from 'node:zlib';
import * as fc from 'fast-check';
import { unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { isZip, readZip, writeZip, ZipError, type ZipErrorCode } from '../../src/project/zip.ts';

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');

function codeOf(run: () => unknown): ZipErrorCode | 'no error' {
  try {
    run();
    return 'no error';
  } catch (error) {
    if (error instanceof ZipError) return error.code;
    throw error;
  }
}

/** A zip with exactly the header values we ask for, including impossible ones. */
function forge(entries: { name: string; body: Uint8Array; size?: number; method?: number; flags?: number; crc?: number; offset?: number }[]): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'latin1');
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(e.flags ?? 0, 2);
    fields.writeUInt16LE(e.method ?? 0, 4);
    fields.writeUInt32LE(e.crc ?? crc32(e.body), 10);
    fields.writeUInt32LE(e.body.length, 14);
    fields.writeUInt32LE(e.size ?? e.body.length, 18);
    fields.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), fields, name, e.body]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(e.offset ?? offset, 10);
    central.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), fields, tail, name]));
    if (e.offset === undefined) {
      parts.push(local);
      offset += local.length;
    }
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('504b0506', 'hex');
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

describe('writeZip', () => {
  it('gives the same bytes whatever order the files come in, with the date fixed at 1980-01-01', () => {
    const one = writeZip([['b.txt', 'two'], ['a/ə.txt', 'one']]);
    const two = writeZip([['a/ə.txt', utf8('one')], ['b.txt', utf8('two')]]);
    expect(hex(one)).toBe(hex(two));
    // DOS time 00:00, DOS date 1980-01-01, in the first local header.
    expect(hex(one.subarray(10, 14))).toBe('00002100');
  });

  it('does not depend on the time zone of the computer', () => {
    const before = process.env['TZ'];
    try {
      const results = ['UTC', 'Pacific/Kiritimati', 'America/Los_Angeles'].map((zone) => {
        process.env['TZ'] = zone;
        return hex(writeZip([['a', 'x']]));
      });
      expect(new Set(results).size).toBe(1);
    } finally {
      if (before === undefined) delete process.env['TZ'];
      else process.env['TZ'] = before;
    }
  });

  it('is understood by another implementation', () => {
    const files = { 'empty.txt': '', 'long.txt': 'ev evler '.repeat(5000), 'words/ünlü.txt': 'göl\n' };
    const unpacked = unzipSync(writeZip(Object.entries(files)));
    expect(Object.fromEntries(Object.entries(unpacked).map(([k, v]) => [k, new TextDecoder().decode(v)]))).toEqual(files);
  });

  it('passes the strict check of Python’s zipfile', ({ skip }) => {
    const python = spawnSync('python3', ['-I', '-X', 'utf8', '-c', `
import io, sys, zipfile
z = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
assert z.testzip() is None
print([(i.filename, i.date_time, i.file_size) for i in z.infolist()])`],
      { input: writeZip([['kelime.dic', 'ev\n'.repeat(400)], ['ı.txt', 'ı']]), encoding: 'utf8' });
    if (python.error) skip('python3 is not installed');
    expect(python.stderr).toBe('');
    expect(python.stdout.trim()).toBe("[('kelime.dic', (1980, 1, 1, 0, 0, 0), 1200), ('ı.txt', (1980, 1, 1, 0, 0, 0), 2)]");
  });

  it.each(['../up', '/etc/passwd', 'C:/x', 'a//b', '', 'a/./b', 'line\nbreak'])('refuses to write the name %j', (name) => {
    expect(codeOf(() => writeZip([[name, 'x']]))).toBe('unsafe-name');
  });

  it('refuses the same name twice', () => {
    expect(codeOf(() => writeZip([['a', '1'], ['a', '2']]))).toBe('unsafe-name');
  });
});

describe('readZip', () => {
  it('gives back whatever was written', async () => {
    const name = fc.stringMatching(/^[a-zəи字𐐷]{1,8}(\/[a-z]{1,5}){0,2}$/u);
    await fc.assert(fc.property(fc.dictionary(name, fc.uint8Array({ maxLength: 300 })), (files) => {
      const read = readZip(writeZip(Object.entries(files)));
      expect([...read].map(([k, v]) => [k, hex(v)]).sort()).toEqual(Object.entries(files).map(([k, v]) => [k, hex(v)]).sort());
    }));
  });

  it('reads what another implementation wrote, skips folders and keeps to the filter', () => {
    const bytes = zipSync({ 'word/': new Uint8Array(), 'word/document.xml': utf8('<w/>'), 'media/big.png': utf8('png') });
    expect([...readZip(bytes).keys()].sort()).toEqual(['media/big.png', 'word/document.xml']);
    expect([...readZip(bytes, { filter: (n) => n.startsWith('word/') }).keys()]).toEqual(['word/document.xml']);
  });

  it('never fails with anything but a ZipError on broken input', async () => {
    const good = writeZip([['a.txt', 'some text that is packed '.repeat(9)], ['b.txt', 'b']]);
    await fc.assert(fc.property(fc.array(fc.tuple(fc.nat(good.length - 1), fc.nat(255)), { minLength: 1, maxLength: 6 }), fc.nat(good.length), (edits, cut) => {
      const broken = good.slice(0, good.length - (cut % 3 === 0 ? cut : 0));
      for (const [at, value] of edits) if (at < broken.length) broken[at] = value;
      codeOf(() => readZip(broken));
    }), { numRuns: 2000 });
  });

  it.each([
    ['../evil.txt'], ['a/../../evil.txt'], ['/etc/passwd'], ['C:\\Windows\\x.dll'], ['c:/x'], ['..\\evil.txt'], ['a\0b'], ['\\\\server\\share'],
  ])('refuses the name %j', (name) => {
    expect(codeOf(() => readZip(forge([{ name, body: utf8('x') }])))).toBe('unsafe-name');
  });

  it('accepts backslashes that some Windows programs write between folders', () => {
    expect([...readZip(forge([{ name: 'texts\\one.txt', body: utf8('x') }])).keys()]).toEqual(['texts/one.txt']);
  });

  it('refuses two files with one name', () => {
    expect(codeOf(() => readZip(forge([{ name: 'a', body: utf8('1') }, { name: 'a', body: utf8('2') }])))).toBe('unsafe-name');
  });

  it('counts entries before looking at them', () => {
    const many = writeZip(Array.from({ length: 30 }, (_, i) => [`f${i}`, 'x']));
    expect(codeOf(() => readZip(many, { maxEntries: 29 }))).toBe('too-many-files');
    expect(readZip(many, { maxEntries: 30 }).size).toBe(30);
  });

  it('refuses by declared size, for one file and for all together', () => {
    const zip = writeZip([['a', 'x'.repeat(600)], ['b', 'y'.repeat(600)]]);
    expect(codeOf(() => readZip(zip, { maxFileBytes: 599 }))).toBe('too-big');
    expect(codeOf(() => readZip(zip, { maxTotalBytes: 1199 }))).toBe('too-big');
    expect(readZip(zip, { maxFileBytes: 600, maxTotalBytes: 1200 }).size).toBe(2);
  });

  it('refuses a file that unpacks to hundreds of times its size', () => {
    const bomb = writeZip([['zeros', new Uint8Array(3 * 1024 * 1024)]]);
    expect(bomb.length).toBeLessThan(10_000);
    expect(codeOf(() => readZip(bomb))).toBe('too-big');
  });

  it('notices data that unpacks to more or less than it says', () => {
    const packed = zipSync({ a: utf8('x'.repeat(5000)) });
    const body = packed.slice(31, 31 + new DataView(packed.buffer).getUint32(18, true));
    const crc = crc32(utf8('x'.repeat(5000)));
    expect(new TextDecoder().decode(readZip(forge([{ name: 'a', body, size: 5000, method: 8, crc }])).get('a'))).toBe('x'.repeat(5000));
    expect(codeOf(() => readZip(forge([{ name: 'a', body, size: 10, method: 8, crc }])))).toBe('damaged');
    expect(codeOf(() => readZip(forge([{ name: 'a', body, size: 5001, method: 8, crc }])))).toBe('damaged');
  });

  it('refuses entries that share their packed bytes', () => {
    const body = utf8('x'.repeat(2000));
    const shared = forge([{ name: 'a', body }, { name: 'b', body, offset: 0 }, { name: 'c', body, offset: 0 }]);
    expect(codeOf(() => readZip(shared))).toBe('damaged');
  });

  it('names the other reasons it cannot go on', () => {
    expect(codeOf(() => readZip(utf8('no zip at all, only text')))).toBe('not-a-zip');
    expect(codeOf(() => readZip(new Uint8Array()))).toBe('not-a-zip');
    expect(codeOf(() => readZip(forge([{ name: 'a', body: utf8('x'), flags: 1 }])))).toBe('unsupported');
    expect(codeOf(() => readZip(forge([{ name: 'a', body: utf8('x'), method: 14 }])))).toBe('unsupported');
    expect(codeOf(() => readZip(forge([{ name: 'a', body: utf8('x'), crc: 1 }])))).toBe('damaged');
  });

  it('works on a view into a larger buffer', () => {
    const zip = writeZip([['a', 'x']]);
    const larger = new Uint8Array(zip.length + 20).fill(7);
    larger.set(zip, 9);
    expect(readZip(larger.subarray(9, 9 + zip.length)).get('a')).toEqual(utf8('x'));
  });
});

it('isZip looks at the first bytes only', () => {
  expect(isZip(writeZip([['a', 'x']]))).toBe(true);
  expect(isZip(writeZip([]))).toBe(true);
  expect(isZip(utf8('PK is a name'))).toBe(false);
  expect(isZip(new Uint8Array())).toBe(false);
});
