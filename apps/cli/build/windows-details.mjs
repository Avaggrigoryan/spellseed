/**
 * Puts our icon and version details into a Windows program. Bun only does that when it runs on Windows, and
 * without it the program would introduce itself as "Bun" in the Explorer and the Task Manager.
 *
 * Everything goes into the resource section that is there already. It has room, because Bun's own icon was
 * large. Format: https://learn.microsoft.com/windows/win32/debug/pe-format
 */

const ICON = 3;
const ICON_GROUP = 14;
const VERSION = 16;
const MANIFEST = 24;
const US_ENGLISH = 0x409;
const UNICODE = 0x4b0;
const HIGH_BIT = 0x80000000;

const aligned = (length, to) => Math.ceil(length / to) * to;
const padded = (bytes) => Buffer.concat([bytes, Buffer.alloc(aligned(bytes.length, 4) - bytes.length)]);

/** The section with the resources, and the fields of the file header that describe it. */
function findResources(program) {
  const header = program.readUInt32LE(0x3c);
  if (program.toString('latin1', 0, 2) !== 'MZ' || program.toString('latin1', header, header + 4) !== 'PE\0\0') throw new Error('This is not a Windows program.');
  const optional = header + 24;
  if (program.readUInt16LE(optional) !== 0x20b) throw new Error('This is not a 64-bit Windows program.');
  const sections = optional + program.readUInt16LE(header + 20);
  for (let i = 0; i < program.readUInt16LE(header + 6); i++) {
    const at = sections + 40 * i;
    if (program.toString('latin1', at, at + 8) !== '.rsrc\0\0\0') continue;
    return {
      checksumAt: optional + 64,
      directorySizeAt: optional + 112 + 2 * 8 + 4,
      address: program.readUInt32LE(at + 12),
      size: Math.min(program.readUInt32LE(at + 8), program.readUInt32LE(at + 16)),
      start: program.readUInt32LE(at + 20),
    };
  }
  throw new Error('This Windows program has no section for resources.');
}

/** All resources as { type, id, language, data }. Resources with names instead of numbers do not occur here. */
function readResources(program, { start, address }) {
  const resources = [];
  const visit = (at, path) => {
    const count = program.readUInt16LE(start + at + 12) + program.readUInt16LE(start + at + 14);
    for (let i = 0; i < count; i++) {
      const id = program.readUInt32LE(start + at + 16 + 8 * i);
      const next = program.readUInt32LE(start + at + 20 + 8 * i);
      if (next >= HIGH_BIT) {
        visit(next - HIGH_BIT, [...path, id]);
        continue;
      }
      const from = start + program.readUInt32LE(start + next) - address;
      const data = Buffer.from(program.subarray(from, from + program.readUInt32LE(start + next + 4)));
      resources.push({ type: path[0], id: path[1], language: id, data });
    }
  };
  visit(0, []);
  return resources;
}

/** Writes the tree of types, numbers and languages, then where each resource is, then the resources. */
function writeResources(resources, address) {
  const types = Map.groupBy([...resources].sort((a, b) => a.type - b.type || a.id - b.id), ({ type }) => type);
  const sizeOfFolder = (entries) => 16 + 8 * entries;
  const folders = [];
  let nextFolder = sizeOfFolder(types.size) + [...types.values()].reduce((sum, some) => sum + sizeOfFolder(some.length), 0);
  const entriesStart = nextFolder + resources.length * sizeOfFolder(1);
  let nextData = entriesStart + resources.length * 16;
  const entries = [];
  const contents = [];

  const folder = (items) => {
    const bytes = Buffer.alloc(sizeOfFolder(items.length));
    bytes.writeUInt16LE(items.length, 14);
    items.forEach(([id, target], i) => {
      bytes.writeUInt32LE(id, 16 + 8 * i);
      bytes.writeUInt32LE(target, 20 + 8 * i);
    });
    return bytes;
  };

  const top = [];
  const middle = [];
  let at = sizeOfFolder(types.size);
  for (const [type, some] of types) {
    top.push([type, at + HIGH_BIT]);
    at += sizeOfFolder(some.length);
    middle.push(folder(some.map(({ id, language, data }) => {
      const target = nextFolder + HIGH_BIT;
      folders.push(folder([[language, entriesStart + entries.length * 16]]));
      const entry = Buffer.alloc(16);
      entry.writeUInt32LE(address + nextData, 0);
      entry.writeUInt32LE(data.length, 4);
      entries.push(entry);
      contents.push(padded(data));
      nextFolder += sizeOfFolder(1);
      nextData += contents.at(-1).length;
      return [id, target];
    })));
  }
  return Buffer.concat([folder(top), ...middle, ...folders, ...entries, ...contents]);
}

/** One block of the version details: sizes, a name, a value and further blocks. */
function block(name, value, isText, inside = []) {
  const title = Buffer.from(`${name}\0`, 'utf16le');
  const start = Buffer.concat([Buffer.alloc(6), title]);
  let bytes = Buffer.concat([padded(start), value]);
  for (const part of inside) bytes = Buffer.concat([padded(bytes), part]);
  bytes.writeUInt16LE(bytes.length, 0);
  bytes.writeUInt16LE(isText ? value.length / 2 : value.length, 2);
  bytes.writeUInt16LE(Number(isText), 4);
  return bytes;
}

function versionDetails(version, texts) {
  const [major = 0, minor = 0, patch = 0] = version.split(/[.-]/).map(Number);
  const numbers = Buffer.alloc(52);
  numbers.writeUInt32LE(0xfeef04bd, 0);
  numbers.writeUInt32LE(0x10000, 4);
  for (const at of [8, 16]) {
    numbers.writeUInt32LE(major * 0x10000 + minor, at);
    numbers.writeUInt32LE(patch * 0x10000, at + 4);
  }
  numbers.writeUInt32LE(0x3f, 24);
  numbers.writeUInt32LE(0x40004, 32); // Windows NT
  numbers.writeUInt32LE(1, 36); // a program
  const translation = Buffer.alloc(4);
  translation.writeUInt16LE(US_ENGLISH, 0);
  translation.writeUInt16LE(UNICODE, 2);
  const nothing = Buffer.alloc(0);
  const strings = Object.entries(texts).map(([name, text]) => block(name, Buffer.from(`${text}\0`, 'utf16le'), true));
  return block('VS_VERSION_INFO', numbers, false, [
    block('StringFileInfo', nothing, true, [block('040904B0', nothing, true, strings)]),
    block('VarFileInfo', nothing, true, [block('Translation', translation, false)]),
  ]);
}

/** Takes an icon file apart: Windows keeps each size as a resource of its own, and a list of them. */
function iconResources(icon) {
  const count = icon.readUInt16LE(4);
  const list = Buffer.alloc(6 + 14 * count);
  icon.copy(list, 0, 0, 6);
  const images = Array.from({ length: count }, (_, i) => {
    const entry = 6 + 16 * i;
    icon.copy(list, 6 + 14 * i, entry, entry + 12);
    list.writeUInt16LE(i + 1, 6 + 14 * i + 12);
    const start = icon.readUInt32LE(entry + 12);
    return { type: ICON, id: i + 1, language: US_ENGLISH, data: icon.subarray(start, start + icon.readUInt32LE(entry + 8)) };
  });
  return [...images, { type: ICON_GROUP, id: 1, language: US_ENGLISH, data: list }];
}

/** The sum that Windows keeps in the header of every program. */
function checksum(program, fieldAt) {
  let sum = 0;
  for (let at = 0; at < program.length; at += 2) {
    if (at === fieldAt || at === fieldAt + 2) continue;
    sum += at + 1 < program.length ? program.readUInt16LE(at) : program[at];
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  return ((sum & 0xffff) + (sum >>> 16)) + program.length;
}

/** Changes the program in place. `texts` are the lines that Windows shows under Properties > Details. */
export function setWindowsDetails(program, { icon, version, texts }) {
  const place = findResources(program);
  // The manifest says that long paths are understood, so it has to stay.
  const kept = readResources(program, place).filter(({ type }) => type === MANIFEST);
  const own = [...iconResources(icon), { type: VERSION, id: 1, language: US_ENGLISH, data: versionDetails(version, { ...texts, FileVersion: version, ProductVersion: version }) }];
  const section = writeResources([...own, ...kept], place.address);
  if (section.length > place.size) throw new Error(`The icon and details need ${section.length} bytes, and there is room for ${place.size}.`);
  program.fill(0, place.start, place.start + place.size);
  section.copy(program, place.start);
  program.writeUInt32LE(section.length, place.directorySizeAt);
  program.writeUInt32LE(checksum(program, place.checksumAt), place.checksumAt);
}
