import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error A build script, which has no types.
import { setWindowsDetails } from '../build/windows-details.mjs';
import { startedFrom, type Circumstances } from '../src/app/started-from.ts';

describe('startedFrom', () => {
  const windows: Circumstances = { platform: 'win32', env: {}, showsText: true, sharedBy: 2, isDetached: false };
  const linux: Circumstances = { platform: 'linux', env: { DISPLAY: ':0' }, showsText: false, sharedBy: null, isDetached: true };

  it('tells a double click from a terminal on Windows by who else uses the window', () => {
    expect(startedFrom({ ...windows, sharedBy: 1 })).toBe('desktop');
    expect(startedFrom(windows)).toBe('terminal');
    expect(startedFrom({ ...windows, sharedBy: null })).toBe('unknown');
  });

  it('never starts a server when another program reads what is printed', () => {
    expect(startedFrom({ ...windows, sharedBy: 1, showsText: false })).toBe('terminal');
    expect(startedFrom({ ...linux, isDetached: false })).toBe('terminal');
  });

  it('starts the app on Linux when a desktop is there and nobody could read the help', () => {
    expect(startedFrom(linux)).toBe('desktop');
    expect(startedFrom({ ...linux, env: { WAYLAND_DISPLAY: 'wayland-0' } })).toBe('desktop');
    expect(startedFrom({ ...linux, env: {} })).toBe('terminal');
  });
});

/** The smallest file that has all the headers that matter, with room for resources and one of them in it: the manifest. */
function smallProgram(room: number): Buffer {
  const program = Buffer.alloc(0x400 + room);
  program.write('MZ', 0, 'latin1');
  program.writeUInt32LE(0x80, 0x3c);
  program.write('PE\0\0', 0x80, 'latin1');
  program.writeUInt16LE(1, 0x86);
  program.writeUInt16LE(240, 0x94);
  program.writeUInt16LE(0x20b, 0x98);
  const section = 0x98 + 240;
  program.write('.rsrc', section, 'latin1');
  program.writeUInt32LE(room, section + 8);
  program.writeUInt32LE(0x1000, section + 12);
  program.writeUInt32LE(room, section + 16);
  program.writeUInt32LE(0x400, section + 20);
  [[0, 24, 0x80000018], [24, 1, 0x80000030], [48, 0x409, 72]].forEach(([at, id, target]) => {
    program.writeUInt16LE(1, 0x400 + at! + 14);
    program.writeUInt32LE(id!, 0x400 + at! + 16);
    program.writeUInt32LE(target!, 0x400 + at! + 20);
  });
  program.writeUInt32LE(0x1000 + 88, 0x400 + 72);
  program.writeUInt32LE(8, 0x400 + 76);
  program.write('manifest', 0x400 + 88, 'latin1');
  return program;
}

describe('setWindowsDetails', () => {
  const icon = readFileSync(new URL('../build/spellseed.ico', import.meta.url));
  const details = { icon, version: '1.2.3', texts: { ProductName: 'Spellseed' } };

  it('puts in icon and version, and keeps the manifest', () => {
    const program = smallProgram(0x10000);
    setWindowsDetails(program, details);
    // Names and values start at multiples of four bytes.
    for (const text of ['ProductName\0\0Spellseed\0', 'FileVersion\0\x001.2.3\0']) expect([text, program.includes(Buffer.from(text, 'utf16le'))]).toEqual([text, true]);
    expect(program.includes('manifest')).toBe(true);
    // The large picture is a PNG, whole.
    expect(program.includes(icon.subarray(icon.indexOf('\x89PNG', 0, 'latin1')))).toBe(true);
    expect(program.readUInt32LE(0x98 + 64)).toBeGreaterThan(program.length);
  });

  it('refuses when there is no room, or when it is no Windows program', () => {
    expect(() => setWindowsDetails(smallProgram(0x1000), details)).toThrow('there is room for 4096');
    expect(() => setWindowsDetails(Buffer.alloc(100), details)).toThrow('not a Windows program');
  });
});
