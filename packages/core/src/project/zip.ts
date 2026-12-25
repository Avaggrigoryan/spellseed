import { deflateSync, inflateSync } from 'fflate';
import { compareWords } from '../util.ts';

/**
 * Zip files, written so that the same content always gives the same bytes, and
 * read with a hard limit on everything a hostile file could use against us.
 * Only the compression itself comes from fflate: the sizes a zip declares are
 * checked here before a single byte is unpacked.
 */

export type ZipErrorCode = 'not-a-zip' | 'damaged' | 'unsupported' | 'unsafe-name' | 'too-many-files' | 'too-big';

export class ZipError extends Error {
  readonly code: ZipErrorCode;
  constructor(code: ZipErrorCode, message: string) {
    super(message);
    this.name = 'ZipError';
    this.code = code;
  }
}

export interface ZipLimits {
  maxEntries: number;
  /** Unpacked size of one file. */
  maxFileBytes: number;
  /** Unpacked size of all files together. */
  maxTotalBytes: number;
  /** Unpacked size divided by packed size, looked at only for files above 1 MB. */
  maxRatio: number;
}

export const ZIP_LIMITS: Readonly<ZipLimits> = {
  maxEntries: 20_000,
  maxFileBytes: 128 * 1024 * 1024,
  maxTotalBytes: 512 * 1024 * 1024,
  maxRatio: 200,
};

export interface ReadZipOptions extends Partial<ZipLimits> {
  /** Unpack only these. Nothing about the others matters: neither their size nor what is wrong with their names. */
  filter?: (name: string) => boolean;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8_NAMES = 0x0800;
const VERSION = 20;
/** 1980-01-01, the earliest date a zip can hold. A real date would make every build different. */
const DOS_DATE = 0x0021;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
}

/** Why a name could escape the folder it is unpacked into, or null when it is fine. */
function nameProblem(name: string): string | null {
  if (name === '' || name.length > 1024) return 'has no usable name';
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'has control characters in its name';
  if (name.startsWith('/') || /^[a-z]:/i.test(name)) return 'names a place outside the archive';
  if (name.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return 'names a place outside the archive';
  }
  return null;
}

/** Entries are sorted by name, so the order they come in does not matter. */
export function writeZip(files: Iterable<readonly [string, string | Uint8Array]>): Uint8Array {
  const encoder = new TextEncoder();
  const entries = [...files]
    .map(([name, content]) => ({ name, data: typeof content === 'string' ? encoder.encode(content) : content }))
    .sort((a, b) => compareWords(a.name, b.name));

  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  let previous: string | undefined;
  for (const { name, data } of entries) {
    const problem = nameProblem(name);
    if (problem !== null) throw new ZipError('unsafe-name', `"${name}" ${problem}.`);
    if (name === previous) throw new ZipError('unsafe-name', `"${name}" is in the archive twice.`);
    previous = name;

    const nameBytes = encoder.encode(name);
    const packed = deflateSync(data, { level: 9 });
    const deflated = packed.length < data.length;
    const body = deflated ? packed : data;

    // The 26 bytes that the local header and the central directory have in common.
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, VERSION, true);
    common.setUint16(2, UTF8_NAMES, true);
    common.setUint16(4, deflated ? 8 : 0, true);
    common.setUint16(6, 0, true);
    common.setUint16(8, DOS_DATE, true);
    common.setUint32(10, crc32(data), true);
    common.setUint32(14, body.length, true);
    common.setUint32(18, data.length, true);
    common.setUint16(22, nameBytes.length, true);
    const commonBytes = new Uint8Array(common.buffer);

    const local = new Uint8Array(30 + nameBytes.length);
    new DataView(local.buffer).setUint32(0, LOCAL, true);
    local.set(commonBytes, 4);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, CENTRAL, true);
    centralView.setUint16(4, VERSION, true);
    central.set(commonBytes, 6);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    parts.push(local, body);
    directory.push(central);
    offset += local.length + body.length;
  }

  if (entries.length > 0xffff) throw new ZipError('too-many-files', 'A zip file can hold at most 65,535 files.');
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  if (offset + directorySize > 0xffffffff) throw new ZipError('too-big', 'A zip file can hold at most 4 GB.');
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, END, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);

  const out = new Uint8Array(offset + directorySize + end.length);
  let position = 0;
  for (const part of [...parts, ...directory, end]) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

function decodeName(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Old archivers wrote names in the computer's own code page and did not say which.
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function findEnd(bytes: Uint8Array, view: DataView): number {
  // The record is 22 bytes plus a comment of up to 65,535.
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at--) {
    if (view.getUint32(at, true) === END) return at;
  }
  throw new ZipError('not-a-zip', 'This is not a zip file, or its end is missing.');
}

export function isZip(bytes: Uint8Array): boolean {
  // "PK" and then either a first file or, in an empty archive, the end record.
  return bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5) && bytes[3] === bytes[2]! + 1;
}

export function readZip(bytes: Uint8Array, options: ReadZipOptions = {}): Map<string, Uint8Array> {
  const limits = { ...ZIP_LIMITS, ...options };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const damaged = (): ZipError => new ZipError('damaged', 'This zip file is damaged. Try to copy or download it again.');

  const end = findEnd(bytes, view);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) {
    throw new ZipError('unsupported', 'This zip file is of the very large kind (Zip64), which is not supported.');
  }
  if (count > limits.maxEntries) {
    throw new ZipError('too-many-files', `This zip file holds ${count} files. The limit is ${limits.maxEntries}.`);
  }

  const files = new Map<string, Uint8Array>();
  let total = 0;
  let packedTotal = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || view.getUint32(at, true) !== CENTRAL) throw damaged();
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const next = at + 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    if (next > end) throw damaged();
    // Some Windows programs separate folders with a backslash.
    const name = decodeName(bytes.subarray(at + 46, at + 46 + nameLength)).replaceAll('\\', '/');
    at = next;

    const isFolder = name.endsWith('/');
    if (options.filter && !options.filter(name)) continue;
    const problem = nameProblem(isFolder ? name.slice(0, -1) : name);
    if (problem !== null) throw new ZipError('unsafe-name', `A file in this zip ${problem}: ${JSON.stringify(name)}.`);
    if (isFolder) continue;
    if (files.has(name)) throw new ZipError('unsafe-name', `This zip holds ${JSON.stringify(name)} twice.`);

    if (flags & 1) throw new ZipError('unsupported', 'This zip file is locked with a password.');
    if (method !== 0 && method !== 8) {
      throw new ZipError('unsupported', `${JSON.stringify(name)} is packed in a way that is not supported.`);
    }
    total += size;
    packedTotal += packedSize;
    if (size > limits.maxFileBytes || total > limits.maxTotalBytes) {
      throw new ZipError('too-big', 'This zip file unpacks to more than the limit.');
    }
    if (size > 1024 * 1024 && size > packedSize * limits.maxRatio) {
      throw new ZipError('too-big', `${JSON.stringify(name)} unpacks to a suspiciously large size.`);
    }

    if (localOffset + 30 > end || view.getUint32(localOffset, true) !== LOCAL) throw damaged();
    const start =
      localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    // Files that share the same packed bytes are how a small zip pretends to be a huge one.
    if (start + packedSize > end || packedTotal > bytes.length) throw damaged();
    const body = bytes.subarray(start, start + packedSize);

    let data: Uint8Array;
    if (method === 0) {
      if (packedSize !== size) throw damaged();
      data = body.slice();
    } else {
      try {
        // The buffer has the declared size and never grows, whatever the packed data says.
        data = inflateSync(body, { out: new Uint8Array(size) });
      } catch {
        throw damaged();
      }
    }
    if (data.length !== size || crc32(data) !== crc) throw damaged();
    files.set(name, data);
  }
  return files;
}
